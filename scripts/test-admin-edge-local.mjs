import assert from 'node:assert/strict'
import { execFileSync, execSync, spawn, spawnSync } from 'node:child_process'
import { createHmac, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { readAdminRequestBody } from '../supabase/functions/_shared/admin-request.mjs'
import { lookupSyntheticOriginal } from '../supabase/functions/_shared/media-confirmation.mjs'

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
const deadline = new AbortController()
let bodyCancelled = false
const stalledBody = new ReadableStream({
  cancel() {
    bodyCancelled = true
  },
})
const stalled = readAdminRequestBody(
  new Request('http://127.0.0.1/', {
    method: 'POST',
    body: stalledBody,
    duplex: 'half',
  }),
  deadline.signal,
)
deadline.abort()
assert.deepEqual(await stalled, { status: 408 })
assert.equal(bodyCancelled, true)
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

const password = process.env.SEUL_TEST_EDGE_PASSWORD
assert.ok(
  /^[a-f0-9]{64}$/.test(password ?? ''),
  'disposable role password required',
)
const asEdge = (statement) =>
  spawnSync(
    'docker',
    [
      'exec',
      '-i',
      db,
      'sh',
      '-c',
      'read -r PGPASSWORD; export PGPASSWORD; exec psql -h 127.0.0.1 -U seul_admin_edge -d postgres -XqAt -v ON_ERROR_STOP=1',
    ],
    { input: `${password}\n${statement};\n`, encoding: 'utf8', timeout: 20000 },
  )
for (const statement of [
  'select id from seul.admin_members',
  "insert into seul.admin_members(role) values ('owner')",
  "update seul.admin_members set role='owner'",
  'delete from seul.admin_audit_events',
  'begin; lock table auth.users in share mode',
  'begin; lock table seul.admin_members in access exclusive mode',
  'select * from auth.sessions',
  "select seul.dispatch_admin_credential(null,null,null,null,null,'session')",
  'select seul.finish_admin_invitation_cancellation(null)',
  'select seul.bootstrap_admin_owner(null,null)',
  'select seul.start_emergency_admin_mfa_recovery(null,null,null)',
  'set role postgres',
  'set role service_role',
  'create table seul.probe(id integer)',
  'create table public.probe(id integer)',
]) {
  const attempted = asEdge(statement)
  assert.equal(attempted.status, 3, 'restricted SQL capability')
  assert.match(attempted.stderr, /permission denied/i)
}
const temp = asEdge(`
  create temporary table admin_members(id uuid);
  create temporary table sessions(id uuid);
  create temporary table users(id uuid);
  select seul.edge_self(null,null,'aal1',null,extract(epoch from clock_timestamp())::bigint+60)->>'state'
`)
assert.equal(temp.status, 0, temp.stderr)
assert.equal(temp.stdout.trim(), 'revoked')

const edge = 'http://127.0.0.1:54321/functions/v1/admin'
async function invoke(action, session, args = {}, options = {}) {
  const response = await fetch(edge, {
    method: options.method ?? 'POST',
    headers: {
      apikey: options.key ?? publicKey,
      ...(session && { Authorization: `Bearer ${session.access_token}` }),
      'Content-Type': options.type ?? 'application/json',
      ...options.headers,
    },
    body:
      options.method && options.method !== 'POST'
        ? undefined
        : (options.raw ?? JSON.stringify({ action, ...args })),
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  })
  return {
    status: response.status,
    body: await response.json().catch(() => null),
  }
}
async function expect(action, session, status, args = {}, options = {}) {
  const result = await invoke(action, session, args, options)
  assert.equal(result.status, status, action)
  return result.body
}
await expect('self', null, 401)
for (const key of [publicKey, keys.ANON_KEY, secretKey])
  await expect('self', { access_token: key }, 401, {}, { key })
const owner = await account()
const ownerId = sql(
  `select seul.bootstrap_admin_owner(${q(owner.id)},${q(randomUUID())})`,
)
const weak = await login(owner)
assert.deepEqual(await expect('self', weak, 200), { state: 'mfa_required' })
await expect('members', weak, 403, { page: 1, pageSize: 20 })
const factor = await enroll(weak)
const strong = await challenge(weak, factor)
assert.deepEqual(await expect('self', strong, 200), {
  state: 'active',
  id: ownerId,
  role: 'owner',
  permissions: ['members:read', 'audit:read', 'members:manage'],
})
await expect('self', { access_token: strong.access_token + 'x' }, 401)
await expect('list_media', weak, 403, { page: 1, pageSize: 10 })
await expect('list_media', strong, 400, { page: 1, pageSize: 51 })
assert.deepEqual(
  await expect('list_media', strong, 200, { page: 1, pageSize: 10 }),
  {
    page: 1,
    pageSize: 10,
    total: 0,
    items: [],
  },
)
await expect('media_status', strong, 404, { intentId: randomUUID() })
const mediaAction = 'authorize_media_upload'
if (process.env.SEUL_MEDIA_LIVE_TEST === '1') {
  const { runLiveMediaTest } = await import('./test-media-live-flow.mjs')
  await runLiveMediaTest({ invoke, expect, sql, q, weak, strong })
  process.exit(0)
}
if (process.env.SEUL_TEST_MEDIA_SIGNING === '1') {
  sql('create extension if not exists pg_cron')
  const requestId = randomUUID()
  await expect(mediaAction, null, 401, { requestId })
  await expect(mediaAction, weak, 403, { requestId })
  await expect(mediaAction, strong, 400, {
    requestId,
    publicId: 'client-chosen',
  })
  const replies = await Promise.all(
    Array.from({ length: 2 }, () =>
      expect(mediaAction, strong, 200, { requestId }),
    ),
  )
  assert.ok(
    JSON.stringify(replies[0]) === JSON.stringify(replies[1]),
    'HTTP replay returns the same packet',
  )
  assert.equal(replies[0].mode, 'synthetic')
  assert.equal(replies[0].endpoint, 'https://media-upload.invalid/image/upload')
  assert.equal(
    sql(
      `select count(*) from seul.media_assets where issuance_key=${q(requestId)}`,
    ),
    '1',
  )
  assert.equal(
    sql(
      `select count(*) from seul.admin_audit_events where request_id=${q(requestId)}`,
    ),
    '1',
  )
  assert.equal(
    sql(
      "select count(*) from cron.job where jobname='seul-media-signing-fixture' and active",
    ),
    '1',
  )

  const tokenClaims = JSON.parse(
    Buffer.from(strong.access_token.split('.')[1], 'base64url'),
  )
  const issue = (key) =>
    `select seul.edge_issue_media_fixture(${q(owner.id)},${q(tokenClaims.session_id)},'aal2',${Number(tokenClaims.exp)},${q(key)},'v2')`
  // These commands use independent psql connections and the real dedicated role.
  const runIssue = (key, statement = issue(key)) =>
    new Promise((resolve, reject) => {
      const child = spawn(
        'docker',
        [
          'exec',
          '-i',
          db,
          'sh',
          '-c',
          'read -r PGPASSWORD; export PGPASSWORD; exec psql -h 127.0.0.1 -U seul_admin_edge -d postgres -XqAt -v ON_ERROR_STOP=1 -v VERBOSITY=verbose',
        ],
        { stdio: ['pipe', 'pipe', 'pipe'] },
      )
      let output = ''
      let errors = ''
      child.stdout.on('data', (data) => {
        output += data
      })
      child.stderr.on('data', (data) => {
        errors += data
      })
      child.on('error', reject)
      child.on('close', (code) => resolve({ code, output, errors }))
      child.stdin.end(
        `${password}\nset statement_timeout='10s'; set application_name='media-signing-test'; ${statement};\n`,
      )
    })
  const secondKey = randomUUID()
  const simultaneous = await Promise.all([
    runIssue(secondKey),
    runIssue(secondKey),
  ])
  assert.ok(simultaneous.every(({ code }) => code === 0))
  assert.deepEqual(
    JSON.parse(simultaneous[0].output),
    JSON.parse(simultaneous[1].output),
  )
  assert.equal(
    JSON.parse((await runIssue(requestId)).output).preset,
    'fixture-preset-v1',
  )
  const confirmation = 'confirm_media_upload'
  const intentId = replies[0].intentId
  await expect(confirmation, weak, 403, { intentId })
  await expect(confirmation, strong, 400, { intentId, width: 100 })
  const response = await expect(confirmation, strong, 200, { intentId })
  assert.deepEqual(response, { intentId, state: 'verified' })
  assert.deepEqual(
    await expect(confirmation, strong, 200, { intentId }),
    response,
  )
  const second = JSON.parse(simultaneous[0].output)
  const { evidence } = lookupSyntheticOriginal(second, 'valid')
  const finish = (
    assetId = evidence.assetId,
    expiry = Number(tokenClaims.exp),
  ) =>
    `select seul.edge_finish_media_confirmation(${q(owner.id)},${q(tokenClaims.session_id)},'aal2',${expiry},${q(second.id)},'seul-media-fixture','${second.publicId}','${assetId}',1,'image','authenticated','jpg',4000,100,100)`
  const expiry = Math.floor(Date.now() / 1000) + 4
  const preparation = `select seul.edge_prepare_media_confirmation(${q(owner.id)},${q(tokenClaims.session_id)},'aal2',${expiry},${q(second.id)})`
  assert.equal((await runIssue(secondKey, preparation)).code, 0)
  await delay(Math.max(0, expiry * 1000 - Date.now() + 50))
  assert.match(
    (await runIssue(secondKey, finish(evidence.assetId, expiry))).errors,
    /42501:/,
  )
  const confirmations = await Promise.all([
    runIssue(secondKey, `begin; ${finish()}; select pg_sleep(0.5); commit`),
    runIssue(secondKey, finish()),
  ])
  assert.ok(
    confirmations.every(
      ({ code, output }) => code === 0 && output.trim() === 'verified',
    ),
  )
  assert.match(
    (await runIssue(secondKey, finish('e'.repeat(32)))).errors,
    /55000:/,
  )
  assert.equal(
    sql(
      `select count(*) from seul.admin_audit_events where resource_id=${q(second.id)} and action='confirm_media_upload'`,
    ),
    '1',
  )
  assert.equal(
    sql(
      `select reconcile_phase from seul.media_assets where id=${q(second.id)}`,
    ),
    'first',
  )
  const publication = 'publish_media'
  await expect(publication, weak, 403, { intentId })
  await expect(publication, strong, 400, { intentId, publicId: 'foreign' })
  const claim = `select seul.edge_prepare_media_publication(${q(owner.id)},${q(tokenClaims.session_id)},'aal2',${Number(tokenClaims.exp)},${q(second.id)})`
  sql(`update seul.media_assets set reconcile_phase='complete',reconcile_next_at=null,
    reconcile_first_completed_at=signature_issued_at+interval '2 hours',
    reconcile_final_completed_at=signature_issued_at+interval '24 hours'
    where provider_account='seul-media-fixture'`)
  const drain = spawn(
    'docker',
    [
      'exec',
      '-i',
      db,
      'psql',
      '-XqAt',
      '-U',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { stdio: ['pipe', 'pipe', 'inherit'] },
  )
  const drainClosed = new Promise((resolve, reject) => {
    drain.on('error', reject)
    drain.on('close', resolve)
  })
  let drained = false
  drain.stdout.on('data', (data) => {
    if (data.toString().includes('job_drained')) drained = true
  })
  let competingClaims
  try {
    drain.stdin.write(
      "begin; set idle_in_transaction_session_timeout='15s'; select seul.tick_media_signing_fixture(); select 'job_drained';\n",
    )
    for (let i = 0; i < 50 && !drained; i++) await delay(40)
    assert.ok(drained)
    const waitingClaim = runIssue(secondKey, claim)
    let waitingForCron = false
    for (let i = 0; i < 50 && !waitingForCron; i++) {
      waitingForCron =
        sql(
          "select exists(select 1 from pg_stat_activity where application_name='media-signing-test' and cardinality(pg_blocking_pids(pid))>0)",
        ) === 't'
      if (!waitingForCron) await delay(40)
    }
    assert.ok(waitingForCron, 'publication waits for the scheduler drain')
    const otherClaim = runIssue(secondKey, claim)
    drain.stdin.end('commit;\n')
    assert.equal(await drainClosed, 0)
    competingClaims = await Promise.all([waitingClaim, otherClaim])
  } finally {
    drain.stdin.destroy()
    await drainClosed
  }
  assert.equal(competingClaims.filter(({ code }) => code === 0).length, 1)
  assert.equal(
    competingClaims.filter(({ errors }) => /55000:/.test(errors)).length,
    1,
  )
  await expect(publication, strong, 409, { intentId: second.id })
  assert.deepEqual(await expect(publication, strong, 200, { intentId }), {
    intentId,
    state: 'published',
  })
  assert.deepEqual(await expect(publication, strong, 200, { intentId }), {
    intentId,
    state: 'published',
  })
  assert.equal(
    sql(
      `select count(*) from seul.admin_audit_events where resource_id=${q(intentId)} and action='publish_media'`,
    ),
    '1',
  )
  assert.equal(
    sql(
      `select count(*) from seul.media_assets where id=${q(intentId)} and original_asset_id <> commercial_asset_id and reconcile_phase='complete' and publish_reconcile_next_at is null`,
    ),
    '1',
  )
  assert.equal(
    sql(
      "select count(*) from cron.job where jobname='seul-media-signing-fixture' and active",
    ),
    '1',
  )
  // A different server-side revision must not rewrite the first intent.
  sql(Array.from({ length: 27 }, () => issue(randomUUID())).join(';'))
  const quota = await Promise.all([
    runIssue(randomUUID()),
    runIssue(randomUUID()),
  ])
  assert.equal(quota.filter(({ code }) => code === 0).length, 1)
  assert.equal(
    quota.filter(({ errors }) => errors.includes('P0429:')).length,
    1,
  )
  assert.equal(
    sql(`select count(*) from seul.media_assets where issued_by=${q(ownerId)}`),
    '30',
  )
  await expect(mediaAction, strong, 429, { requestId: randomUUID() })

  const alternate = await account()
  const setup = await login(alternate)
  const alternateStrong = await challenge(setup, await enroll(setup))
  sql(
    `insert into seul.admin_members(auth_user_id,role,status,activated_at) values (${q(alternate.id)},'admin','active',now())`,
  )
  await expect(mediaAction, alternateStrong, 200, { requestId: randomUUID() })
  const alternateClaims = JSON.parse(
    Buffer.from(alternateStrong.access_token.split('.')[1], 'base64url'),
  )
  const actorChange = spawn(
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
    {
      stdio: ['pipe', 'pipe', 'inherit'],
    },
  )
  const actorChangeResult = new Promise((resolve, reject) => {
    actorChange.on('error', reject)
    actorChange.on('close', resolve)
  })
  let locked = false
  actorChange.stdout.on('data', (data) => {
    if (data.toString().includes('role_lock_held')) locked = true
  })
  try {
    actorChange.stdin.write(
      `begin; set idle_in_transaction_session_timeout='15s'; select seul.lock_admin_lifecycle(); update seul.admin_members set role='operator' where auth_user_id=${q(alternate.id)}; select 'role_lock_held';\n`,
    )
    for (let i = 0; i < 100 && !locked; i++) await delay(40)
    assert.ok(locked, 'role change holds the shared lifecycle lock')
    const waiting = runIssue(
      randomUUID(),
      `select seul.edge_issue_media_fixture(${q(alternate.id)},${q(alternateClaims.session_id)},'aal2',${Number(alternateClaims.exp)},${q(randomUUID())},'v1')`,
    )
    let blocked = false
    for (let i = 0; i < 30 && !blocked; i++) {
      blocked =
        sql(
          "select exists(select 1 from pg_stat_activity where application_name='media-signing-test' and cardinality(pg_blocking_pids(pid))>0)",
        ) === 't'
      if (!blocked) await delay(40)
    }
    assert.ok(blocked, 'signing waits for role change before authorization')
    actorChange.stdin.end('commit;\n')
    assert.equal(await actorChangeResult, 0)
    assert.match((await waiting).errors, /42501:/)
  } finally {
    actorChange.stdin.destroy()
    await actorChangeResult
  }
  await expect(mediaAction, alternateStrong, 403, { requestId: randomUUID() })
  sql(
    `update seul.admin_members set role='admin',status='inactive',deactivated_at=now() where auth_user_id=${q(alternate.id)}`,
  )
  await expect(mediaAction, alternateStrong, 403, { requestId: randomUUID() })
  await expect('delete_media', weak, 403, { intentId })
  await expect('delete_media', strong, 409, { intentId: second.id })
  assert.deepEqual(await expect('delete_media', strong, 200, { intentId }), {
    intentId,
    state: 'deleted',
  })
  await expect('publish_media', strong, 409, { intentId })
  assert.deepEqual(await expect('delete_media', strong, 200, { intentId }), {
    intentId,
    state: 'deleted',
  })
  assert.equal(
    sql(`select count(*) from seul.media_assets where id=${q(intentId)}
    and original_public_id is not null and commercial_public_id is not null
    and original_absent_at is not null and commercial_absent_at is not null
    and delete_next_at is null`),
    '1',
  )
  sql(`delete from auth.sessions where user_id=${q(owner.id)}`)
  const reservedCopy = JSON.parse(
    competingClaims.find(({ code }) => code === 0).output,
  )
  const revokedFinish = await runIssue(
    secondKey,
    `select seul.edge_finish_media_publication(${q(owner.id)},${q(tokenClaims.session_id)},'aal2',${Number(tokenClaims.exp)},${q(second.id)},${q(reservedCopy.token)},'seul-media-fixture','${reservedCopy.publicId}','${'c'.repeat(32)}',1,'image','upload','jpg',2000,100,100,'${evidence.assetId}_1')`,
  )
  assert.match(revokedFinish.errors, /42501:/)
  assert.equal(
    sql(`select count(*) from seul.media_assets where id=${q(second.id)}
    and lifecycle_state='publish_pending' and publish_reconcile_next_at is not null and published_at is null`),
    '1',
  )
  assert.ok(
    [401, 403].includes(
      (await invoke(mediaAction, strong, { requestId })).status,
    ),
  )
  console.log(
    'Media signing: HTTP, replay, independent sessions, quota and revocation passed',
  )
  process.exit(0)
}
await expect(mediaAction, strong, 503, { requestId: randomUUID() })
const legacySigningKey = inspected[2].Config.Env.find((entry) =>
  entry.startsWith('GOTRUE_JWT_SECRET='),
)?.slice('GOTRUE_JWT_SECRET='.length)
assert.ok(legacySigningKey)
const claims = JSON.parse(
  Buffer.from(strong.access_token.split('.')[1], 'base64url').toString('utf8'),
)
claims.exp = Math.floor(Date.now() / 1000) - 60
const expired = [
  Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString(
    'base64url',
  ),
  Buffer.from(JSON.stringify(claims)).toString('base64url'),
].join('.')
await expect(
  'self',
  {
    access_token: `${expired}.${createHmac('sha256', legacySigningKey).update(expired).digest('base64url')}`,
  },
  401,
)
await expect('self', strong, 400, { subject_id: owner.id })
await expect('self', strong, 400, {}, { raw: '{' })
await expect('self', strong, 413, {}, { raw: ' '.repeat(4097) })
await expect('self', strong, 405, {}, { method: 'GET' })
await expect('self', strong, 415, {}, { type: 'text/plain' })
const preflight = await fetch(edge, {
  method: 'OPTIONS',
  headers: {
    Origin: 'http://127.0.0.1:5173',
    'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'authorization, content-type',
  },
  signal: AbortSignal.timeout(5000),
})
assert.ok([200, 204].includes(preflight.status))
assert.ok(
  preflight.headers.get('Access-Control-Allow-Methods')?.includes('POST'),
)
await expect(
  'self',
  strong,
  200,
  {},
  { headers: { Origin: 'http://127.0.0.1:5173' } },
)
await expect(
  'self',
  strong,
  403,
  {},
  { headers: { Origin: 'https://unapproved.example' } },
)
await expect('members', strong, 400, { page: 1, pageSize: 51 })
await expect('bootstrap', strong, 400)
await expect('emergency', strong, 400)

const target = await account()
const targetWeak = await login(target)
assert.deepEqual(await expect('self', targetWeak, 200), { state: 'none' })
const invitation = randomUUID()
const query = { email: target.email, role: 'operator', requestId: invitation }
assert.deepEqual(await expect('invite', strong, 200, query), {
  invitationId: invitation,
  delivered: true,
})
assert.deepEqual(await expect('self', targetWeak, 200), { state: 'invited' })
await expect('resend', strong, 200, { targetId: invitation })
const inbox = await fetch('http://127.0.0.1:54324/api/v1/messages', {
  signal: AbortSignal.timeout(5000),
})
const messages = (await inbox.json()).messages.filter((message) =>
  message.To.some((to) => to.Address === target.email),
)
assert.equal(messages.length, 2)
const proofs = []
for (const { ID } of messages) {
  const response = await fetch(
    `http://127.0.0.1:54324/api/v1/message/${encodeURIComponent(ID)}`,
    { signal: AbortSignal.timeout(5000) },
  )
  const link = new URL((await response.json()).Text.trim())
  assert.equal(link.origin, 'http://127.0.0.1:5173')
  const fields = new URLSearchParams(link.hash.slice(1))
  assert.equal(fields.get('invitation'), invitation)
  proofs.push(fields.get('proof'))
}
const newProofHash = sql(
  `select encode(invitation_proof_hash,'hex') from seul.admin_members where id=${q(invitation)}`,
)
assert.ok(proofs[0] !== proofs[1], 'resending must rotate the proof')
const { createHash } = await import('node:crypto')
const proof = proofs.find(
  (value) =>
    createHash('sha256').update(`${invitation}:${value}`).digest('hex') ===
    newProofHash,
)
assert.ok(proof)
const accept = { targetId: invitation, requestId: randomUUID(), proof }
await expect('accept_invitation', targetWeak, 403, accept)
const targetFactor = await enroll(targetWeak)
const targetStrong = await challenge(targetWeak, targetFactor)
const oldProof = proofs.find((value) => value !== proof)
const rejected = await invoke('accept_invitation', targetStrong, {
  ...accept,
  proof: oldProof,
})
assert.ok([400, 403, 409].includes(rejected.status))
await expect('accept_invitation', targetStrong, 200, accept)
await expect('members', targetStrong, 403, { page: 1, pageSize: 20 })
assert.deepEqual(await expect('self', targetStrong, 200), {
  state: 'active',
  id: invitation,
  role: 'operator',
  permissions: [],
})
await expect('change_role', strong, 200, {
  targetId: invitation,
  requestId: randomUUID(),
  role: 'admin',
})
await expect('audit', targetStrong, 403, { page: 1, pageSize: 20 })
const team = await expect('members', strong, 200, { page: 1, pageSize: 20 })
assert.deepEqual(Object.keys(team.items[0]).sort(), [
  'activatedAt',
  'createdAt',
  'id',
  'invitationEmail',
  'mfaStatus',
  'role',
  'status',
])
const audit = await expect('audit', strong, 200, { page: 1, pageSize: 20 })
assert.ok(audit.items.some(({ action }) => action === 'change_role'))
assert.ok(!JSON.stringify(audit).includes(target.email))
await expect('deactivate', strong, 200, {
  targetId: invitation,
  requestId: randomUUID(),
})
assert.deepEqual(await expect('self', targetStrong, 200), { state: 'revoked' })
await expect('reactivate', strong, 200, {
  targetId: invitation,
  requestId: randomUUID(),
})
assert.deepEqual(await expect('self', targetStrong, 200), { state: 'revoked' })
await expect('accept_invitation', targetStrong, 403, accept)
const recovery = randomUUID()
await expect('start_recovery', strong, 200, {
  targetId: invitation,
  requestId: recovery,
})
const afterRecovery = await login(target)
assert.deepEqual(await expect('self', afterRecovery, 200), {
  state: 'recover_mfa',
})
const newFactor = await enroll(afterRecovery)
const recovered = await challenge(afterRecovery, newFactor)
await expect('complete_recovery', recovered, 200, { requestId: recovery })
assert.deepEqual(
  await expect('complete_recovery', recovered, 200, { requestId: recovery }),
  { changed: false },
)
assert.equal((await expect('self', recovered, 200)).state, 'active')
await expect('audit', recovered, 403, { page: 1, pageSize: 20 })
await expect('deactivate', strong, 200, {
  targetId: invitation,
  requestId: randomUUID(),
})
await expect('reactivate', strong, 200, {
  targetId: invitation,
  requestId: randomUUID(),
})
await expect('complete_recovery', recovered, 403, { requestId: recovery })

const pending = randomUUID()
await expect('invite', strong, 200, {
  email: `${pending}@example.test`,
  role: 'admin',
  requestId: pending,
})
const cancellation = { targetId: pending, requestId: randomUUID() }
await Promise.all([
  expect('cancel_invitation', strong, 200, cancellation),
  expect('cancel_invitation', strong, 200, {
    ...cancellation,
    requestId: randomUUID(),
  }),
])
await expect('cancel_invitation', strong, 200, cancellation)
assert.equal(
  sql(`select count(*) from seul.admin_members where id=${q(pending)}`),
  '0',
)
const forbidden = await fetch('http://127.0.0.1:54321/rest/v1/rpc/edge_self', {
  method: 'POST',
  headers: {
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    'Content-Profile': 'seul',
    'Content-Type': 'application/json',
  },
  body: '{}',
  signal: AbortSignal.timeout(5000),
})
assert.equal(forbidden.status, 406)
console.log(
  'OK: dedicated SQL connection, Edge authorization, DTO, invitations, revocation, MFA and private routes',
)
