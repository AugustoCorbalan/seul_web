import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'

const container = 'supabase_db_seul-store-local'
const docker = (args) =>
  execFileSync('docker', args, { encoding: 'utf8', timeout: 20_000 })
assert.equal(process.argv.length, 2)
assert.ok(!existsSync('supabase/.temp/project-ref'))
const inspection = JSON.parse(docker(['inspect', container]))[0]
const bindings = inspection.NetworkSettings.Ports['5432/tcp']
assert.ok(
  bindings?.length &&
    bindings.every(({ HostIp }) => ['127.0.0.1', '::1'].includes(HostIp)),
)
assert.equal(inspection.State.Health.Status, 'healthy')
assert.deepEqual(Object.keys(inspection.NetworkSettings.Networks), [
  'seul-local',
])
assert.equal(
  docker([
    'ps',
    '--filter',
    'name=seul-store-local',
    '--format',
    '{{.Names}}',
  ]).trim(),
  container,
)

const args = (db) => [
  'exec',
  '-i',
  container,
  'psql',
  '-XqAt',
  '-v',
  'ON_ERROR_STOP=1',
  '-U',
  'postgres',
  '-d',
  db,
]
const sql = (db, statement) => docker([...args(db), '-c', statement]).trim()
const uuid = (n) => `'00000000-0000-4000-8000-${String(n).padStart(12, '0')}'`
const owner = uuid(1)
const second = uuid(2)
const third = uuid(3)
const member = (user) =>
  `(select id from seul.admin_members where auth_user_id=${user})`
const bootstrap = (user, req) =>
  `select seul.bootstrap_admin_owner(${user},${uuid(req)})`
const change = (actor, target, operation, req, role = null) =>
  `select seul.change_admin_member(${actor},${target},'${operation}',${uuid(req)},${role ? `'${role}'` : 'null'},null,${operation === 'accept_invitation' ? `sha256(convert_to(${target}::text||':'||repeat('a',64),'UTF8'))` : 'null'})`
const invite = (req) =>
  `select seul.register_admin_invitation(${owner}, 'test-admin@example.test', 'operator', ${uuid(req)})`
const count = (db, clause) => Number(sql(db, `select count(*) from ${clause}`))
const schema = docker([
  'exec',
  container,
  'pg_dump',
  '-U',
  'postgres',
  '--schema-only',
  '--no-owner',
  '--no-acl',
  '--schema=auth',
  '--schema=seul',
  'postgres',
])

function connect(db, name) {
  const child = spawn('docker', args(db), { stdio: ['pipe', 'pipe', 'pipe'] })
  let output = ''
  let errors = ''
  child.stdin.on('error', () => {})
  child.stdout.on('data', (data) => {
    output += data
  })
  child.stderr.on('data', (data) => {
    errors += data
  })
  const result = new Promise((resolve, reject) => {
    child.on('error', reject)
    child.on('close', (code) => resolve({ code, errors }))
  })
  child.stdin.write(
    `\\set VERBOSITY verbose\nset statement_timeout='12s'; set application_name='${name}';\n`,
  )
  return { child, result, ready: () => output.includes('held_lock') }
}

async function waitFor(check, label) {
  const deadline = Date.now() + 8500
  while (Date.now() < deadline) {
    if (check()) return
    await delay(40)
  }
  throw new Error(`No se observó ${label}`)
}

async function compete(db, first, last, rejected) {
  const a = connect(db, 'seul-race-first')
  const b = connect(db, 'seul-race-waiter')
  try {
    a.child.stdin.write(`begin; ${first};\nselect 'held_lock';\n`)
    await waitFor(a.ready, 'la primera mutación')
    b.child.stdin.end(`${last};\n`)
    await waitFor(
      () =>
        sql(
          db,
          "select count(*) from pg_stat_activity where datname=current_database() and application_name='seul-race-waiter' and wait_event_type='Lock' and wait_event='advisory'",
        ) === '1',
      'el bloqueo real de la segunda conexión',
    )
    a.child.stdin.end('commit;\n')
    assert.deepEqual(await a.result, { code: 0, errors: '' })
    const outcome = await b.result
    assert.notEqual(outcome.code, 0)
    assert.match(outcome.errors, new RegExp(`ERROR:\\s+${rejected}:`))
  } finally {
    a.child.stdin.destroy()
    b.child.stdin.destroy()
    await Promise.allSettled([a.result, b.result])
  }
}

assert.equal(count('postgres', 'seul.admin_members'), 0)
assert.equal(count('postgres', 'seul.admin_audit_events'), 0)
const scenarios = [
  [
    'bootstrap paralelo',
    bootstrap(owner, 10),
    bootstrap(second, 11),
    '55000',
    'empty',
    1,
  ],
  [
    'desactivación mutua',
    change(owner, member(second), 'deactivate', 10),
    change(second, member(owner), 'deactivate', 11),
    '42501',
    'owners',
    1,
  ],
  [
    'desactivar dos owners',
    change(owner, member(second), 'deactivate', 10),
    change(owner, member(owner), 'deactivate', 11),
    '23514',
    'owners',
    1,
  ],
  [
    'degradar dos owners',
    change(owner, member(second), 'change_role', 10, 'admin'),
    change(owner, member(owner), 'change_role', 11, 'operator'),
    '23514',
    'owners',
    1,
  ],
  [
    'desactivar y degradar',
    change(owner, member(second), 'deactivate', 10),
    change(owner, member(owner), 'change_role', 11, 'operator'),
    '23514',
    'owners',
    1,
  ],
  [
    'actor degradado mientras espera',
    change(owner, member(second), 'change_role', 10, 'admin'),
    change(second, member(third), 'deactivate', 11),
    '42501',
    'owners',
    1,
  ],
  [
    'cancelar frente a aceptar',
    change(owner, uuid(8), 'cancel_invitation', 10),
    change(third, uuid(8), 'accept_invitation', 11),
    '55000',
    'invited',
    1,
  ],
  [
    'aceptar frente a cancelar',
    change(third, uuid(8), 'accept_invitation', 10),
    change(owner, uuid(8), 'cancel_invitation', 11),
    '55000',
    'invited',
    1,
  ],
  [
    'aceptar el mismo comprobante dos veces',
    change(third, uuid(8), 'accept_invitation', 10),
    change(third, uuid(8), 'accept_invitation', 11),
    '55000',
    'invited',
    1,
  ],
  [
    'invitaciones al mismo destino',
    invite(10),
    invite(11),
    '23505',
    'bootstrapped',
    1,
  ],
]

for (const [name, first, last, rejected, setup, owners] of scenarios) {
  const db = `seul_admin_race_${randomBytes(8).toString('hex')}`
  sql('postgres', `create database ${db} template template0`)
  try {
    execFileSync('docker', args(db), {
      input: schema,
      encoding: 'utf8',
      timeout: 20_000,
    })
    sql(
      db,
      `insert into auth.users(id,email_confirmed_at) values (${owner},now()),(${second},now()),(${third},now())`,
    )
    if (setup !== 'empty') sql(db, bootstrap(owner, 99))
    if (setup === 'owners') {
      sql(
        db,
        `insert into seul.admin_members(auth_user_id,role,status,activated_at)
                values (${second},'owner','active',now()),(${third},'operator','active',now())`,
      )
    }
    if (setup === 'invited') {
      sql(
        db,
        `${invite(8)};
        update auth.users set email='test-admin@example.test' where id=${third};
        select seul.change_admin_member(${owner},${uuid(8)},'bind_invitation',${uuid(8)},null,${third});
        select seul.issue_admin_invitation_proof(${owner},${uuid(8)},
          sha256(convert_to(${uuid(8)}::text||':'||repeat('a',64),'UTF8')))`,
      )
    }
    const auditBefore = count(db, 'seul.admin_audit_events')
    await compete(db, first, last, rejected)
    assert.equal(
      count(db, "seul.admin_members where role='owner' and status='active'"),
      owners,
    )
    assert.equal(count(db, 'seul.admin_audit_events'), auditBefore + 1)
    assert.equal(
      count(db, `seul.admin_audit_events where request_id=${uuid(11)}`),
      0,
    )
    assert.equal(
      count(db, `seul.admin_audit_events where request_id=${uuid(10)}`),
      1,
    )
    if (setup === 'owners') {
      assert.equal(
        sql(
          db,
          `select status from seul.admin_members where auth_user_id=${third}`,
        ),
        'active',
      )
      const expected =
        (name.includes('degrad') && !name.startsWith('desactivar')) ||
        name.startsWith('actor')
          ? 'admin:active'
          : 'owner:inactive'
      assert.equal(
        sql(
          db,
          `select role||':'||status from seul.admin_members where auth_user_id=${second}`,
        ),
        expected,
      )
    }
    if (setup === 'invited') {
      assert.equal(
        sql(db, `select status from seul.admin_members where id=${uuid(8)}`),
        name.startsWith('cancelar') ? 'cancelled' : 'active',
      )
    }
    if (setup === 'bootstrapped') {
      assert.equal(count(db, "seul.admin_members where status='invited'"), 1)
    }
    console.log(`OK ${name} · ${rejected}`)
  } finally {
    sql('postgres', `drop database ${db}`)
  }
}
