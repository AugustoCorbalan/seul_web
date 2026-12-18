import assert from 'node:assert/strict'
import { execFileSync, execSync, spawn } from 'node:child_process'
import { createHmac, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import {
  createLocalAdminExecutor,
  reconcileLocalMfaRecovery,
  verifyLocalAdminCredential,
} from './admin-session-executor.mjs'

const db = 'supabase_db_seul-store-local'
const auth = 'http://127.0.0.1:54321/auth/v1'
const docker = (args, input) =>
  execFileSync('docker', args, {
    input,
    encoding: 'utf8',
    timeout: 20000,
    stdio: 'pipe',
  })
const sql = (statement) =>
  docker(
    [
      'exec',
      '-i',
      db,
      'psql',
      '-XqAt',
      '-v',
      'ON_ERROR_STOP=1',
      '-U',
      'postgres',
    ],
    `${statement};\n`,
  ).trim()
const q = (value) => {
  assert.match(value, /^[0-9a-f-]{36}$/)
  return `'${value}'`
}
assert.deepEqual(process.argv.slice(2), ['--disposable'])
assert.ok(!existsSync('supabase/.temp/project-ref'))
const inspected = JSON.parse(
  docker([
    'inspect',
    db,
    'supabase_kong_seul-store-local',
    'supabase_auth_seul-store-local',
  ]),
)
for (const container of inspected) {
  assert.equal(container.State.Health.Status, 'healthy')
  assert.deepEqual(Object.keys(container.NetworkSettings.Networks), [
    'seul-local',
  ])
  for (const port of Object.values(container.NetworkSettings.Ports)
    .flat()
    .filter(Boolean)) {
    assert.ok(['127.0.0.1', '::1'].includes(port.HostIp))
  }
}
assert.equal(sql('select count(*) from auth.users'), '0')
const binary =
  process.platform === 'win32'
    ? 'node_modules\\.bin\\supabase.cmd'
    : 'node_modules/.bin/supabase'
const keys = JSON.parse(
  execSync(`${binary} status -o json`, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }),
)
const publicKey = keys.PUBLISHABLE_KEY || keys.ANON_KEY
const secretKey = keys.SERVICE_ROLE_KEY
assert.ok(publicKey && secretKey)

async function request(
  path,
  { body, token, method = body ? 'POST' : 'GET', privileged = false } = {},
) {
  const response = await fetch(`${auth}${path}`, {
    method,
    headers: {
      apikey: privileged ? secretKey : publicKey,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok)
    throw new Error(
      `GoTrue ${method} ${path.split('?')[0]}: ${response.status}`,
    )
  return response.json()
}

async function account() {
  const email = `session-${randomUUID()}@example.test`
  const password = randomUUID()
  const user = await request('/admin/users', {
    body: { email, password, email_confirm: true },
    token: secretKey,
    privileged: true,
  })
  return { id: user.id, email, password }
}

const login = ({ email, password }) =>
  request('/token?grant_type=password', { body: { email, password } })
const refresh = ({ refresh_token }) =>
  request('/token?grant_type=refresh_token', { body: { refresh_token } })
const enroll = (session) =>
  request('/factors', {
    body: { factor_type: 'totp', friendly_name: randomUUID() },
    token: session.access_token,
  })

// RFC 6238 for this test client only. The application delegates MFA to GoTrue.
function code(secret, offset = 0) {
  let bits = ''
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  for (const character of secret.replace(/=+$/, ''))
    bits += alphabet.indexOf(character).toString(2).padStart(5, '0')
  const key = Buffer.from(
    (bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)),
  )
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + offset))
  const digest = createHmac('sha1', key).update(counter).digest()
  return String(
    (digest.readUInt32BE(digest.at(-1) & 15) & 0x7fffffff) % 1000000,
  ).padStart(6, '0')
}

async function challenge(session, factor, offset = 0) {
  const { id } = await request(`/factors/${factor.id}/challenge`, {
    body: {},
    token: session.access_token,
  })
  return request(`/factors/${factor.id}/verify`, {
    body: { challenge_id: id, code: code(factor.totp.secret, offset) },
    token: session.access_token,
  })
}

const attest = (session) =>
  verifyLocalAdminCredential(session.access_token, publicKey)
const base = ({ subject, session, aal }) =>
  `${q(subject)},${q(session)},'${aal}'`
const recent = (credential) =>
  `${base(credential)},${credential.totpAt ?? 'null'}`
const requireSession = (credential) =>
  sql(`select seul.require_current_admin_session(${base(credential)})`)
const requireRecent = (credential) =>
  sql(`select seul.require_recent_admin_owner(${recent(credential)})`)

async function concurrentRecovery(credential, targetId, accepted, competing) {
  const connect = (name) => {
    const child = spawn(
      'docker',
      [
        'exec',
        '-i',
        db,
        'psql',
        '-XqAt',
        '-v',
        'ON_ERROR_STOP=1',
        '-U',
        'postgres',
      ],
      { stdio: ['pipe', 'pipe', 'pipe'] },
    )
    let output = ''
    let error = ''
    child.stdin.on('error', () => {})
    child.stdout.on('data', (chunk) => {
      output += chunk
    })
    child.stderr.on('data', (chunk) => {
      error += chunk
    })
    const completion = new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('close', (code) => resolve({ code, error }))
    })
    child.stdin.write(
      `SET application_name='${name}'; SET statement_timeout='12s';\n`,
    )
    return { child, completion, held: () => output.includes('recovery_held') }
  }
  const waitFor = async (predicate) => {
    const limit = Date.now() + 7000
    while (!predicate()) {
      if (Date.now() > limit)
        throw new Error('No se observó la sincronización de recuperación')
      await delay(40)
    }
  }
  const command = (requestId) =>
    `select seul.start_admin_mfa_recovery(${recent(credential)},${q(targetId)},${q(requestId)});`
  const first = connect('seul-recovery-first')
  const second = connect('seul-recovery-waiter')
  try {
    first.child.stdin.write(
      `begin; ${command(accepted)} select 'recovery_held';\n`,
    )
    await waitFor(first.held)
    second.child.stdin.end(`${command(competing)}\n`)
    await waitFor(
      () =>
        sql(`select count(*) from pg_stat_activity
      where application_name='seul-recovery-waiter' and wait_event_type='Lock' and wait_event='advisory'`) ===
        '1',
    )
    first.child.stdin.end('commit;\n')
    assert.equal((await first.completion).code, 0)
    const rejected = await second.completion
    assert.notEqual(rejected.code, 0)
    assert.match(rejected.error, /recovery already pending/)
  } finally {
    first.child.stdin.destroy()
    second.child.stdin.destroy()
    await Promise.allSettled([first.completion, second.completion])
  }
}
const run = createLocalAdminExecutor({
  publishableKey: publicKey,
  store: {
    finishCancellation: (targetId) =>
      sql(`select seul.finish_admin_invitation_cancellation(${q(targetId)})`),
    dispatch: (credential, operation, input = {}) => {
      assert.match(operation, /^[a-z_]+$/)
      assert.ok(Number.isSafeInteger(credential.expiresAt))
      const { targetId, requestId, recipient, role } = input
      if (recipient !== undefined)
        assert.match(recipient, /^[a-z0-9-]+@example\.test$/)
      if (role !== undefined)
        assert.ok(['owner', 'admin', 'operator'].includes(role))
      const result =
        sql(`select seul.dispatch_admin_credential(${recent(credential)},${credential.expiresAt},'${operation}',
        ${targetId ? q(targetId) : 'null'},${requestId ? q(requestId) : 'null'},
        ${recipient ? `'${recipient}'` : 'null'},${role ? `'${role}'` : 'null'})`)
      const value = result ? JSON.parse(result) : null
      return typeof value === 'boolean' ? (value ? 't' : 'f') : value
    },
  },
})
const cleanup = (targetId, requestId) =>
  reconcileLocalMfaRecovery({
    serviceKey: secretKey,
    targetId,
    requestId,
    listFactors: (target, request) =>
      JSON.parse(
        sql(
          `select coalesce(json_agg(f),'[]') from seul.admin_mfa_recovery_factors(${q(target)},${q(request)}) f`,
        ),
      ),
  })

const owner = await account()
const member = sql(
  `select seul.bootstrap_admin_owner(${q(owner.id)},${q(randomUUID())})`,
)
const login1 = await login(owner)
const weak = await attest(login1)
assert.equal(weak.aal, 'aal1')
await assert.rejects(verifyLocalAdminCredential(publicKey, publicKey))
if (keys.ANON_KEY && keys.ANON_KEY !== publicKey)
  await assert.rejects(verifyLocalAdminCredential(keys.ANON_KEY, publicKey))
await assert.rejects(verifyLocalAdminCredential(secretKey, publicKey))
const [header, payload, signature] = login1.access_token.split('.')
const tampered = JSON.parse(Buffer.from(payload, 'base64url').toString())
tampered.aal = 'aal2'
await assert.rejects(
  verifyLocalAdminCredential(
    `${header}.${Buffer.from(JSON.stringify(tampered)).toString('base64url')}.${signature}`,
    publicKey,
  ),
)
const legacySecret = inspected[2].Config.Env.find((entry) =>
  entry.startsWith('GOTRUE_JWT_SECRET='),
)
  ?.split('=')
  .slice(1)
  .join('=')
assert.ok(
  legacySecret,
  'local legacy signing key required for the expired JWT fixture',
)
const fixtureHeader = Buffer.from(
  JSON.stringify({ alg: 'HS256', typ: 'JWT' }),
).toString('base64url')
const signedFixture = (expiration) => {
  const data = JSON.parse(Buffer.from(payload, 'base64url').toString())
  data.exp = expiration
  const signed = `${fixtureHeader}.${Buffer.from(JSON.stringify(data)).toString('base64url')}`
  return `${signed}.${createHmac('sha256', legacySecret).update(signed).digest('base64url')}`
}
const epoch = Math.floor(Date.now() / 1000)
assert.equal(
  (await verifyLocalAdminCredential(signedFixture(epoch + 60), publicKey))
    .subject,
  owner.id,
)
await assert.rejects(
  verifyLocalAdminCredential(signedFixture(epoch - 60), publicKey),
)
const factor = await enroll(login1)
assert.throws(() => requireSession(weak), /authorization denied/)
const verified = await challenge(login1, factor)
const strong = await attest(verified)
assert.equal(strong.aal, 'aal2')
assert.equal(strong.session, weak.session)
assert.ok(Number.isSafeInteger(strong.totpAt))
assert.equal(requireRecent(strong), member)
assert.equal(await run(verified.access_token, 'session'), member)
const renewed = await refresh(verified)
const refreshed = await attest(renewed)
assert.equal(refreshed.totpAt, strong.totpAt)
assert.equal(refreshed.session, strong.session)
await delay(1100) // A second distinct JWT epoch is required to observe a change.
const challengedAgain = await challenge(renewed, factor, 1)
const fresh = await attest(challengedAgain)
assert.equal(fresh.session, strong.session)
assert.ok(fresh.totpAt > strong.totpAt)
const invitation = randomUUID()
await run(challengedAgain.access_token, 'invite', {
  targetId: invitation,
  requestId: invitation,
  recipient: `cancel-${randomUUID()}@example.test`,
  role: 'operator',
})
await run(challengedAgain.access_token, 'prepare_invitation', {
  targetId: invitation,
})
await run(challengedAgain.access_token, 'cancel_invitation', {
  targetId: invitation,
  requestId: invitation,
})
assert.equal(
  sql(`select count(*) from seul.admin_members where id=${q(invitation)}`),
  '0',
)
await run(challengedAgain.access_token, 'cancel_invitation', {
  targetId: invitation,
  requestId: invitation,
})
console.log(
  'OK GoTrue: login aal1, TOTP aal2, refresh conserva AMR, desafío fresco actualiza AMR',
)

const target = await account()
const targetMember = randomUUID()
sql(`insert into seul.admin_members(id, auth_user_id, role, status, activated_at)
  values (${q(targetMember)},${q(target.id)},'admin','active',now())`)
const targetLogin = await login(target)
const targetFactor = await enroll(targetLogin)
const targetVerified = await challenge(targetLogin, targetFactor)
const targetCredential = await attest(targetVerified)
assert.equal(requireSession(targetCredential), targetMember)
await run(challengedAgain.access_token, 'deactivate', {
  targetId: targetMember,
  requestId: randomUUID(),
})
const targetRenewed = await refresh(targetVerified)
const disabled = await attest(targetRenewed)
assert.equal(disabled.session, targetCredential.session)
assert.throws(() => requireSession(disabled), /authorization denied/)
await run(challengedAgain.access_token, 'reactivate', {
  targetId: targetMember,
  requestId: randomUUID(),
})
assert.throws(() => requireSession(disabled), /authorization denied/)
const targetNewLogin = await login(target)
const targetNewVerified = await challenge(targetNewLogin, targetFactor, 1)
assert.equal(await run(targetNewVerified.access_token, 'session'), targetMember)
console.log(
  'OK corte de sesión original tras desactivación, renovación y reactivación',
)
const targetCurrent = await attest(targetNewVerified)
assert.throws(() => requireRecent(targetCurrent), /active owner required/)
assert.throws(
  () => requireSession({ ...fresh, session: targetCredential.session }),
  /authorization denied/,
)
const recovery = randomUUID()
await assert.rejects(
  run(targetNewVerified.access_token, 'start_recovery', {
    targetId: member,
    requestId: recovery,
  }),
  /active owner required/,
)
await concurrentRecovery(
  await attest(challengedAgain),
  targetMember,
  recovery,
  randomUUID(),
)
assert.throws(() => requireSession(targetCredential), /authorization denied/)
await assert.rejects(refresh(targetNewVerified))
await run(challengedAgain.access_token, 'start_recovery', {
  targetId: targetMember,
  requestId: recovery,
})
const nextLogin = await login(target)
await assert.rejects(enroll(nextLogin), /403/)
await assert.rejects(
  run(nextLogin.access_token, 'complete_recovery', { requestId: recovery }),
  /completion denied/,
)
const old = sql(
  `select factor_id from seul.admin_mfa_recovery_factors(${q(targetMember)},${q(recovery)})`,
)
assert.equal(old, targetFactor.id)
await cleanup(targetMember, recovery)
await cleanup(targetMember, recovery)
const afterCleanupLogin = await login(target)
await assert.rejects(challenge(afterCleanupLogin, targetFactor), /4\d\d/)
const nextFactor = await enroll(afterCleanupLogin)
const nextVerified = await challenge(afterCleanupLogin, nextFactor)
for (const operation of ['deactivate', 'reactivate']) {
  await run(challengedAgain.access_token, operation, {
    targetId: targetMember,
    requestId: randomUUID(),
  })
}
await assert.rejects(
  run(nextVerified.access_token, 'complete_recovery', { requestId: recovery }),
  /completion denied/,
)
await cleanup(targetMember, recovery)
const currentLogin = await login(target)
const currentVerified = await challenge(currentLogin, nextFactor, 1)
const complete = () =>
  run(currentVerified.access_token, 'complete_recovery', {
    requestId: recovery,
  })
assert.equal(await complete(), 't')
assert.equal(await complete(), 'f')
assert.equal(await run(currentVerified.access_token, 'session'), targetMember)
console.log(
  'OK recuperación MFA: revocación, fallo parcial cerrado, reintento y nuevo TOTP',
)

const emergency = randomUUID()
assert.throws(
  () =>
    sql(
      `select seul.start_emergency_admin_mfa_recovery(${q(member)},${q(target.id)},${q(emergency)})`,
    ),
  /verified emergency target required/,
)
execFileSync(
  process.execPath,
  [
    'scripts/admin-mfa-recovery-local.mjs',
    'emergency',
    member,
    emergency,
    owner.id,
    '--identity-verified',
  ],
  { encoding: 'utf8', timeout: 20000, stdio: 'pipe' },
)
await assert.rejects(refresh(challengedAgain))
await cleanup(member, emergency)
const emergencyLogin = await login(owner)
const emergencyFactor = await enroll(emergencyLogin)
const emergencyVerified = await challenge(emergencyLogin, emergencyFactor)
assert.equal(
  await run(emergencyVerified.access_token, 'complete_recovery', {
    requestId: emergency,
  }),
  't',
)
assert.equal(await run(emergencyVerified.access_token, 'session'), member)
assert.equal(
  sql(
    `select origin from seul.admin_audit_events where request_id=${q(emergency)} and action='start_mfa_recovery'`,
  ),
  'emergency',
)
console.log(
  'OK recuperación de emergencia conserva al último owner, con identidad comprobada y TOTP nuevo',
)
