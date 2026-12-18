import assert from 'node:assert/strict'
import { execFileSync, execSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import {
  cancelAdminInvitation,
  deliverLocalAdminInvitation,
  sendLocalAdminInvitation,
} from './admin-auth-invitation.mjs'

const db = 'supabase_db_seul-store-local'
const api = 'http://127.0.0.1:54321/auth/v1'
const mail = 'http://127.0.0.1:54324'
const redirect = 'http://127.0.0.1:5173/admin/accept-invitation'
const docker = (args) =>
  execFileSync('docker', args, { encoding: 'utf8', timeout: 20_000 })
const sql = (text) =>
  execFileSync(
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
    { input: `${text};\n`, encoding: 'utf8', timeout: 20_000, stdio: 'pipe' },
  ).trim()
const uuid = (value) => {
  assert.match(value, /^[0-9a-f-]{36}$/)
  return `'${value}'`
}

assert.deepEqual(process.argv.slice(2), ['--disposable'])
assert.ok(!existsSync('supabase/.temp/project-ref'))
const containers = docker([
  'ps',
  '--filter',
  'name=seul-store-local',
  '--format',
  '{{.Names}}',
])
  .trim()
  .split(/\r?\n/)
assert.deepEqual(
  containers.sort(),
  ['auth', 'db', 'inbucket', 'kong'].map(
    (name) => `supabase_${name}_seul-store-local`,
  ),
)
for (const container of JSON.parse(docker(['inspect', ...containers]))) {
  assert.equal(container.State.Health.Status, 'healthy')
  assert.deepEqual(Object.keys(container.NetworkSettings.Networks), [
    'seul-local',
  ])
  for (const binding of Object.values(container.NetworkSettings.Ports)
    .flat()
    .filter(Boolean)) {
    assert.ok(['127.0.0.1', '::1'].includes(binding.HostIp))
  }
}
assert.equal(
  sql(`select json_build_array(
  (select count(*) from auth.users), (select count(*) from auth.sessions),
  (select count(*) from auth.mfa_factors), (select count(*) from seul.admin_members),
  (select count(*) from seul.admin_audit_events))`),
  '[0, 0, 0, 0, 0]',
)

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
const secretKey = keys.SERVICE_ROLE_KEY
assert.ok(secretKey && keys.ANON_KEY)

async function request(
  path,
  { body, token = secretKey, admin = true, manual = false } = {},
) {
  const response = await fetch(`${api}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      apikey: admin ? secretKey : keys.ANON_KEY,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: manual ? 'manual' : 'error',
    signal: AbortSignal.timeout(10_000),
  })
  return response
}

async function mailIds(email, count, onboarding = false) {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    const request = await fetch(`${mail}/api/v1/messages`, {
      signal: AbortSignal.timeout(2_000),
      redirect: 'error',
    })
    assert.equal(request.status, 200)
    const { messages } = await request.json()
    const matching = messages.filter(
      (item) =>
        item.To.some(({ Address }) => Address === email) &&
        item.Subject.startsWith('Incorporación administrativa') === onboarding,
    )
    if (matching.length >= count) return matching.map(({ ID }) => ID)
    await delay(100)
  }
  throw new Error('Mailpit no recibió el correo esperado')
}

async function confirmMessage(messageId, identity) {
  const result = await fetch(
    `${mail}/api/v1/message/${encodeURIComponent(messageId)}`,
    { signal: AbortSignal.timeout(2_000), redirect: 'error' },
  )
  assert.equal(result.status, 200)
  const { HTML, Text } = await result.json()
  const url = (HTML || Text)
    .match(/https?:\/\/[^"<>\s]+\/auth\/v1\/verify\?[^"<>\s]+/)?.[0]
    ?.replaceAll('&amp;', '&')
  if (!url) throw new Error('Falta el enlace de Auth en Mailpit')
  const link = new URL(url)
  assert.ok(
    ['127.0.0.1', 'localhost'].includes(link.hostname) && link.port === '54321',
  )
  assert.equal(link.searchParams.get('redirect_to'), redirect)
  const response = await request(
    `${link.pathname.slice('/auth/v1'.length)}${link.search}`,
    { manual: true, token: keys.ANON_KEY, admin: false },
  )
  assert.equal(response.status, 303)
  const location = new URL(response.headers.get('location'))
  assert.ok(`${location.origin}${location.pathname}` === redirect)
  const token = new URLSearchParams(location.hash.slice(1)).get('access_token')
  if (!token) throw new Error('Falta la sesión de aceptación')
  const user = await request('/user', { token, admin: false })
  assert.equal(user.status, 200)
  assert.equal((await user.json()).id, identity)
  return token
}

const syntheticEmail = (name) => `${name}-${randomUUID()}@example.test`
const ownerEmail = syntheticEmail('owner')
const ownerResponse = await request('/admin/users', {
  body: { email: ownerEmail, email_confirm: true },
})
assert.equal(ownerResponse.status, 200)
const owner = uuid((await ownerResponse.json()).id)
sql(`select seul.bootstrap_admin_owner(${owner},${uuid(randomUUID())})`)

const intent = (email) => {
  const id = randomUUID()
  const ref = uuid(id)
  const change = (actor, op, extra = '') =>
    sql(
      `select seul.change_admin_member(${actor},${ref},'${op}',${ref}${extra})`,
    )
  return {
    register: () =>
      sql(
        `select seul.register_admin_invitation(${owner},'${email}','operator',${ref})`,
      ),
    prepare: () => ({
      ...JSON.parse(
        sql(
          `select row_to_json(p) from seul.prepare_admin_invitation(${owner},${ref}) p`,
        ),
      ),
      id,
    }),
    bind: (identity) =>
      change(owner, 'bind_invitation', `,null,${uuid(identity)}`),
    cancel: () => change(owner, 'cancel_invitation'),
    finish: () =>
      sql(`select seul.finish_admin_invitation_cancellation(${ref})`),
    issueProof: (hash) => {
      assert.match(hash, /^[0-9a-f]{64}$/)
      sql(
        `select seul.issue_admin_invitation_proof(${owner},${ref},decode('${hash}','hex'))`,
      )
    },
    deliver: deliverLocalAdminInvitation,
    accept: (identity, proof, requestId = id) => {
      if (proof !== null) assert.match(proof, /^[0-9a-f]{64}$/)
      const hash =
        proof === null
          ? null
          : createHash('sha256').update(`${id}:${proof}`).digest('hex')
      const value = hash === null ? 'null' : `decode('${hash}','hex')`
      return sql(
        `select seul.change_admin_member(${uuid(identity)},${ref},'accept_invitation',${uuid(requestId)},null,null,${value})`,
      )
    },
    id,
  }
}

async function readProof(email, expectedId, count = 1) {
  const [id] = await mailIds(email, count, true)
  const response = await fetch(
    `${mail}/api/v1/message/${encodeURIComponent(id)}`,
    {
      redirect: 'error',
      signal: AbortSignal.timeout(2000),
    },
  )
  assert.equal(response.status, 200)
  const { Text } = await response.json()
  const link = new URL(Text.trim())
  assert.equal(`${link.origin}${link.pathname}`, redirect)
  const fields = new URLSearchParams(link.hash.slice(1))
  assert.equal(fields.get('invitation'), expectedId)
  return fields.get('proof')
}

async function createIdentity(email, attributes) {
  const response = await request('/admin/users', {
    body: { email, ...attributes },
  })
  assert.equal(response.status, 200)
  return (await response.json()).id
}

async function requestLogin(email) {
  const response = await request(
    `/recover?redirect_to=${encodeURIComponent(redirect)}`,
    { body: { email }, token: keys.ANON_KEY, admin: false },
  )
  assert.equal(response.status, 200)
}

const existing = intent(ownerEmail)
assert.throws(
  existing.register,
  /recipient already has an administrative membership/,
)

const email = syntheticEmail('invited')
const pending = intent(email)
pending.register()
pending.register()
let preparationCalls = 0
await assert.rejects(
  sendLocalAdminInvitation({
    ...pending,
    secretKey,
    prepare: () => {
      if (++preparationCalls === 2) throw new Error('interrupción de prueba')
      return pending.prepare()
    },
  }),
  /interrupción de prueba/,
)
assert.equal(pending.prepare().identity_id, pending.id)
await sendLocalAdminInvitation({ ...pending, secretKey })
const oldProof = await readProof(email, pending.id)
await requestLogin(email)
const [loginLink] = await mailIds(email, 1)
await confirmMessage(loginLink, pending.id)
await sendLocalAdminInvitation({ ...pending, secretKey })
const proof = await readProof(email, pending.id, 2)
assert.throws(
  () => pending.accept(pending.id, null),
  /unconsumed invitation proof/,
)
assert.throws(
  () => pending.accept(pending.id, oldProof),
  /unconsumed invitation proof/,
)
assert.equal(pending.accept(pending.id, proof), 't')
assert.equal(pending.accept(pending.id, proof), 'f')
assert.throws(
  () => pending.accept(pending.id, proof, randomUUID()),
  /confirmed pending invitation required/,
)
console.log(
  'OK creación recuperada, comprobante rotado y aceptación consumida una sola vez',
)

const cancelledEmail = syntheticEmail('cancelled')
const cancelled = intent(cancelledEmail)
cancelled.register()
await sendLocalAdminInvitation({ ...cancelled, secretKey })
const cancelledProof = await readProof(cancelledEmail, cancelled.id)
await requestLogin(cancelledEmail)
const [cancelledLogin] = await mailIds(cancelledEmail, 1)
const cancelledSession = await confirmMessage(cancelledLogin, cancelled.id)
await assert.rejects(
  cancelAdminInvitation({
    ...cancelled,
    finish: () => {
      throw new Error('limpieza interrumpida')
    },
  }),
  /limpieza interrumpida/,
)
assert.throws(
  () => cancelled.accept(cancelled.id, cancelledProof),
  /confirmed pending invitation required/,
)
assert.equal(await cancelAdminInvitation(cancelled), 'f')
assert.equal(cancelled.finish(), 'f')
assert.equal(
  sql(`select count(*) from auth.users where id=${uuid(cancelled.id)}`),
  '0',
)
assert.equal(
  sql(`select count(*) from auth.sessions where user_id=${uuid(cancelled.id)}`),
  '0',
)
assert.equal(
  sql(
    `select count(*) from auth.one_time_tokens where user_id=${uuid(cancelled.id)}`,
  ),
  '0',
)
assert.notEqual(
  (await request('/user', { token: cancelledSession, admin: false })).status,
  200,
)
assert.equal(
  sql(`select count(*) from seul.admin_members where id=${uuid(cancelled.id)}`),
  '0',
)
const replacement = intent(cancelledEmail)
replacement.register()
await sendLocalAdminInvitation({ ...replacement, secretKey })
await requestLogin(cancelledEmail)
const [replacementLogin] = await mailIds(cancelledEmail, 2)
await confirmMessage(replacementLogin, replacement.id)
assert.throws(
  () => replacement.accept(replacement.id, cancelledProof),
  /unconsumed invitation proof/,
)
assert.equal(await cancelAdminInvitation(replacement), 't')
console.log(
  'OK limpieza exclusiva recuperable, revocación de sesión y reinvitación sin reutilizar pruebas',
)

const sharedEmail = syntheticEmail('shared')
const password = randomUUID()
const sharedId = await createIdentity(sharedEmail, {
  email_confirm: true,
  password,
})
const signIn = await request('/token?grant_type=password', {
  body: { email: sharedEmail, password },
  token: keys.ANON_KEY,
  admin: false,
})
assert.equal(signIn.status, 200)
const sharedSession = (await signIn.json()).access_token
const shared = intent(sharedEmail)
shared.register()
await sendLocalAdminInvitation({ ...shared, secretKey })
const sharedProof = await readProof(sharedEmail, shared.id)
assert.equal(shared.prepare().identity_id, sharedId)
assert.equal(await cancelAdminInvitation(shared), 't')
assert.equal(
  (await request('/user', { token: sharedSession, admin: false })).status,
  200,
)
assert.equal(
  sql(`select count(*) from auth.identities where user_id=${uuid(sharedId)}`),
  '1',
)
assert.throws(
  () => shared.accept(sharedId, sharedProof),
  /administrative member not found/,
)
const fresh = intent(sharedEmail)
fresh.register()
await sendLocalAdminInvitation({ ...fresh, secretKey })
assert.throws(
  () => fresh.accept(sharedId, sharedProof),
  /unconsumed invitation proof/,
)
assert.equal(await cancelAdminInvitation(fresh), 't')
console.log(
  'OK identidad compartida, vínculo y sesión preservados sin habilitar una invitación anterior',
)

const late = intent(syntheticEmail('late'))
late.register()
const lateRecipient = late.prepare().recipient
assert.equal(await cancelAdminInvitation(late), 't')
const rejected = await request('/admin/users', {
  body: {
    id: late.id,
    email: lateRecipient,
    app_metadata: { seul_invitation_id: late.id },
  },
})
assert.ok(!rejected.ok)
assert.equal(
  sql(`select count(*) from auth.users where id=${uuid(late.id)}`),
  '0',
)
console.log('OK aprovisionamiento tardío rechazado por el INSERT real de Auth')
console.log(
  'Restaurá la base de prueba con supabase:reset:local tras detener Identity.',
)
