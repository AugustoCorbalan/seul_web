import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'

const container = 'supabase_db_seul-store-local'
const database = 'seul_media_test_' + randomBytes(8).toString('hex')
const docker = (args) =>
  execFileSync('docker', args, { encoding: 'utf8', timeout: 20_000 }).trim()

assert.equal(process.argv.length, 2)
assert.ok(!existsSync('supabase/.temp/project-ref'))
const inspection = JSON.parse(docker(['inspect', container]))[0]
assert.equal(inspection.State.Health.Status, 'healthy')
assert.deepEqual(Object.keys(inspection.NetworkSettings.Networks), [
  'seul-local',
])
const bindings = inspection.NetworkSettings.Ports['5432/tcp']
assert.ok(
  bindings?.length &&
    bindings.every(({ HostIp }) => ['127.0.0.1', '::1'].includes(HostIp)),
)

const psql = (db) => [
  'exec',
  '-i',
  container,
  'psql',
  '-h',
  '/var/run/postgresql',
  '-XqAt',
  '-v',
  'ON_ERROR_STOP=1',
  '-U',
  'postgres',
  '-d',
  db,
]
const sql = (statement, db = database) => docker([...psql(db), '-c', statement])
const id = (n) =>
  "'abcc0000-0000-4000-8000-" + String(n).padStart(12, '0') + "'"
const issued = "'2026-01-01T00:00:00Z'"
const reserve = (n) =>
  [
    id(n),
    "'cloudinary'",
    "'seul-test'",
    "'awaiting_upload'",
    "'seul/original/" + String(n).padStart(32, '0') + "'",
    id(1),
    id(n),
    1,
    "'test-key-v1'",
    "'sha256'",
    "'test-preset-v1'",
    issued,
    issued + "::timestamptz+interval '1 hour'",
    issued + "::timestamptz+interval '30 minutes'",
    "'first'",
    issued + "::timestamptz+interval '2 hours'",
    0,
  ].join(',')
const verify = (asset, external) =>
  "update seul.media_assets set lifecycle_state='verified',original_asset_id='" +
  external +
  "',original_version=1,original_format='png',original_bytes=100,width=5,height=5," +
  "mime_type='image/png',original_verified_at=" +
  issued +
  ' where id=' +
  id(asset)
const retire = (asset) =>
  "update seul.media_assets set lifecycle_state='delete_pending',delete_requested_at=now() where id=" +
  id(asset)

function connection(name) {
  const child = spawn('docker', psql(database), {
    stdio: ['pipe', 'pipe', 'pipe'],
  })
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
    "\\set VERBOSITY verbose\nset statement_timeout='15s'; set application_name='" +
      name +
      "';\n",
  )
  return { child, result, ready: () => output.includes('media_lock_held') }
}

async function waitFor(check) {
  const deadline = Date.now() + 8000
  while (Date.now() < deadline) {
    if (check()) return
    await delay(40)
  }
  throw new Error('Timed out waiting for the competing transaction')
}

async function compete(first, second, expected) {
  const a = connection('media-race-first')
  const b = connection('media-race-second')
  try {
    a.child.stdin.write('begin; ' + first + ";\nselect 'media_lock_held';\n")
    await waitFor(a.ready)
    b.child.stdin.end(second + ';\n')
    await waitFor(
      () =>
        sql(
          "select exists (select from pg_stat_activity where datname=current_database() and application_name='media-race-second' and cardinality(pg_blocking_pids(pid))>0)",
        ) === 't',
    )
    a.child.stdin.end('commit;\n')
    const [winner, loser] = await Promise.all([a.result, b.result])
    assert.equal(winner.code, 0, winner.errors)
    assert.equal(loser.code, 3, loser.errors)
    assert.ok(loser.errors.includes(expected + ':'), loser.errors)
  } finally {
    for (const session of [a, b]) session.child.stdin.destroy()
    await Promise.allSettled([a.result, b.result])
  }
}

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
sql('create database ' + database + ' template template0', 'postgres')
try {
  execFileSync('docker', psql(database), {
    input: schema,
    encoding: 'utf8',
    timeout: 20_000,
  })
  sql(
    "insert into seul.products(name,slug,description,price_minor) values ('Fixture','media-race','',100);" +
      'insert into seul.admin_members(id,invitation_email,invited_at,role) values (' +
      id(1) +
      ",'media-race@example.test',now(),'admin');" +
      'insert into seul.media_assets(id,provider,provider_account,lifecycle_state,original_public_id,' +
      'issued_by,issuance_key,signing_protocol,signing_key_ref,signing_algorithm,signing_preset,' +
      'signature_issued_at,signature_expires_at,intent_expires_at,reconcile_phase,reconcile_next_at,reconcile_attempts) values ' +
      [2, 3, 4, 5, 6, 7].map((n) => '(' + reserve(n) + ')').join(',') +
      ';' +
      [2, 3, 4, 6, 7].map((n) => verify(n, String(n).repeat(32))).join(';'),
  )
  await compete(
    'insert into seul.product_images(product_id,media_asset_id,alt) select id,' +
      id(2) +
      ",'Race fixture' from seul.products order by id limit 1",
    retire(2),
    '23503',
  )
  assert.equal(
    sql(
      'select count(*) from seul.product_images where media_asset_id=' + id(2),
    ),
    '1',
  )
  console.log('ok - product attachment commits before deletion')

  await compete(
    retire(3),
    "insert into seul.size_guides(name,media_asset_id,alt) values ('Race fixture'," +
      id(3) +
      ",'Fixture')",
    '23503',
  )
  assert.equal(
    sql('select count(*) from seul.size_guides where media_asset_id=' + id(3)),
    '0',
  )
  console.log('ok - deletion commits before guide attachment')

  const shared = 'a'.repeat(32)
  await compete(
    "update seul.media_assets set lifecycle_state='publish_pending',commercial_public_id='seul/commercial/" +
      'b'.repeat(32) +
      "',commercial_asset_id='" +
      shared +
      "',publish_reconcile_next_at=now(),commercial_version=1,commercial_format='png',commercial_bytes=100,commercial_width=5,commercial_height=5,commercial_verified_at=" +
      issued +
      ' where id=' +
      id(4),
    verify(5, shared),
    '23505',
  )
  assert.equal(
    sql(
      'select original_asset_id is null from seul.media_assets where id=' +
        id(5),
    ),
    't',
  )
  console.log('ok - concurrent original and copy cannot share an Asset ID')

  const reservePublication = (n) =>
    "update seul.media_assets set lifecycle_state='publish_pending',commercial_public_id='seul/commercial/" +
    String(n).repeat(32) +
    "',publish_reconcile_next_at=now(),publish_execution_token=gen_random_uuid()," +
    "publish_lease_until=now()+interval '90 seconds' where id=" +
    id(n)
  const reserveDeletion = (n) =>
    "update seul.media_assets set lifecycle_state='delete_pending',delete_requested_at=now()," +
    "delete_next_at=now()+interval '5 minutes' where id=" +
    id(n)
  await compete(reservePublication(6), reserveDeletion(6), '23514')
  await compete(reserveDeletion(7), reservePublication(7), '23514')
  assert.equal(
    sql('select lifecycle_state from seul.media_assets where id=' + id(6)),
    'publish_pending',
  )
  assert.equal(
    sql('select lifecycle_state from seul.media_assets where id=' + id(7)),
    'delete_pending',
  )
  console.log('ok - publication and deletion reservations cannot win together')
} finally {
  sql('drop database ' + database + ' with (force)', 'postgres')
}
