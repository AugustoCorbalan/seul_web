import { execFileSync, execSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { reconcileLocalMfaRecovery } from './admin-session-executor.mjs'

const db = 'supabase_db_seul-store-local'
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const [operation, memberId, requestId, verifiedUserId, attestation] =
  process.argv.slice(2)
const emergency = operation === 'emergency'
if (
  existsSync('supabase/.temp/project-ref') ||
  (!emergency && operation !== 'resume') ||
  !uuid.test(memberId ?? '') ||
  !uuid.test(requestId ?? '') ||
  (emergency
    ? process.argv.length !== 7 ||
      !uuid.test(verifiedUserId ?? '') ||
      attestation !== '--identity-verified'
    : process.argv.length !== 5)
)
  throw new Error(
    'Uso local: emergency <member> <request> <verified-auth-user> --identity-verified | resume <member> <request>',
  )

const docker = (args, input) =>
  execFileSync('docker', args, {
    input,
    encoding: 'utf8',
    timeout: 20000,
    stdio: 'pipe',
  })
for (const service of [
  db,
  'supabase_auth_seul-store-local',
  'supabase_kong_seul-store-local',
]) {
  const [container] = JSON.parse(docker(['inspect', service]))
  if (
    container.State.Health.Status !== 'healthy' ||
    !container.NetworkSettings.Networks['seul-local'] ||
    Object.values(container.NetworkSettings.Ports)
      .flat()
      .filter(Boolean)
      .some(({ HostIp }) => !['127.0.0.1', '::1'].includes(HostIp))
  )
    throw new Error('Se requiere el perfil Identity saludable y aislado')
}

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
if (emergency)
  sql(
    `select seul.start_emergency_admin_mfa_recovery('${memberId}','${verifiedUserId}','${requestId}')`,
  )
if (
  sql(`select count(*) from seul.admin_audit_events where resource_type='admin_member'
    and resource_id='${memberId}' and request_id='${requestId}' and action='start_mfa_recovery'`) !==
  '1'
)
  throw new Error('No existe una recuperación autorizada con esa correlación')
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
await reconcileLocalMfaRecovery({
  serviceKey: keys.SERVICE_ROLE_KEY,
  targetId: memberId,
  requestId,
  listFactors: (target, request) =>
    JSON.parse(
      sql(
        `select coalesce(json_agg(f),'[]') from seul.admin_mfa_recovery_factors('${target}','${request}') f`,
      ),
    ),
})
console.log(
  'Factores anteriores reconciliados. El TOTP nuevo y la sesión nueva son necesarios para completar la recuperación.',
)
