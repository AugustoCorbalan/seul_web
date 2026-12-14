/* global fetch, AbortSignal */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

assert.deepEqual(process.argv.slice(2), ['--disposable'])
const container = 'supabase_db_seul-store-local'
const sql = (statement) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      container,
      'psql',
      '-XqAt',
      '-U',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    {
      input: statement,
      encoding: 'utf8',
      timeout: 10000,
    },
  ).trim()
const id = 'ef000000-0000-4000-8000-000000000004'
const response = await fetch(
  'http://127.0.0.1:54321/functions/v1/media-reconcile',
  {
    method: 'POST',
    signal: AbortSignal.timeout(5000),
  },
)
assert.ok([401, 403].includes(response.status))
sql('create extension if not exists pg_net;')
assert.equal(
  sql("select count(*) from seul.media_assets where provider='cloudinary';"),
  '0',
)
sql(`
  insert into seul.admin_members(id,invitation_email,invited_at,role)
  values ('ef000000-0000-4000-8000-000000000001','worker-fixture@example.test',now(),'admin');
  insert into seul.media_assets(id,provider,provider_account,lifecycle_state,original_public_id,
    issued_by,issuance_key,signing_protocol,signing_key_ref,signing_algorithm,signing_preset,
    signature_issued_at,signature_expires_at,intent_expires_at,reconcile_phase,reconcile_next_at,reconcile_attempts)
  select '${id}','cloudinary','seul-media-fixture','awaiting_upload','seul/original/'||repeat('d',32),
    'ef000000-0000-4000-8000-000000000001','ef000000-0000-4000-8000-000000000003',
    1,'fixture-v1','sha256','fixture-preset-v1',t,t+interval '1 hour',t+interval '15 minutes',
    'first',t+interval '2 hours',0 from (select date_trunc('second',now())-interval '25 hours' t) s;
  select seul.ensure_media_signing_fixture_job();
`)
let acknowledged = false
execFileSync('docker', ['restart', container], {
  timeout: 30000,
  stdio: 'pipe',
})
for (let i = 0; i < 45; i++) {
  try {
    acknowledged =
      sql(
        `select reconcile_phase<>'first' from seul.media_assets where id='${id}';`,
      ) === 't'
  } catch {
    // Postgres and pg_cron can take a few seconds to recover after the restart.
  }
  if (acknowledged) break
  await delay(2000)
}
assert.ok(
  acknowledged,
  'scheduled Cron dispatch must persist the first acknowledgement',
)
sql('select seul.tick_media_signing_fixture();')
let completed = false
for (let i = 0; i < 15; i++) {
  completed =
    sql(
      `select reconcile_phase='complete' from seul.media_assets where id='${id}';`,
    ) === 't'
  if (completed) break
  await delay(1000)
}
assert.ok(completed, 'overdue second phase must persist its acknowledgement')
sql('select seul.tick_media_signing_fixture();')
assert.equal(
  sql(
    "select count(*) from cron.job where jobname='seul-media-signing-fixture';",
  ),
  '0',
)
assert.equal(
  sql(
    `select count(*) from seul.admin_audit_events where resource_id='${id}';`,
  ),
  '2',
)
console.log(
  'ok - Cron, pg_net, authenticated Edge, inventory and durable acknowledgement',
)
