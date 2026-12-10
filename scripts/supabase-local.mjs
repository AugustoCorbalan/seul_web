import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const commands = new Map([
  ['reset', ['db', 'reset']],
  ['migrate', ['migration', 'up']],
  ['test', ['test', 'db', 'supabase/tests', '--network-id', 'seul-local']],
])

const deferredServices = [
  'realtime',
  'storage-api',
  'imgproxy',
  'postgres-meta',
  'studio',
  'logflare',
  'vector',
  'supavisor',
]
const profileExclusions = new Map([
  ['identity', ['postgrest', 'edge-runtime']],
  ['api', ['edge-runtime']],
  ['edge', []],
])

const action = process.argv[2]
const exclusions = profileExclusions.get(action)
const args = exclusions
  ? [
      'start',
      '--network-id',
      'seul-local',
      '--exclude',
      [...deferredServices, ...exclusions].join(','),
      '--output-format',
      'json',
    ]
  : commands.get(action)
if (!args || process.argv.length !== 3) {
  console.error(
    'Usá uno de los scripts npm locales de Supabase sin argumentos extra.',
  )
  process.exit(1)
}

if (existsSync('supabase/.temp/project-ref')) {
  console.error(
    'Esta copia está vinculada. Usá una copia de trabajo exclusivamente local.',
  )
  process.exit(1)
}

if (exclusions) {
  const running = spawnSync(
    'docker',
    ['ps', '--filter', 'name=seul-store-local', '--format', '{{.Names}}'],
    { encoding: 'utf8' },
  )
  if (running.status !== 0 || running.stdout.trim()) {
    console.error(
      'Verificá Docker y detené el perfil local activo antes de cambiar de perfil.',
    )
    process.exit(1)
  }
}

// The CLI prints the local keys on successful startup. Keep its stdout private.
const stdio = exclusions ? ['inherit', 'pipe', 'pipe'] : 'inherit'
const result =
  process.platform === 'win32'
    ? spawnSync(['supabase.cmd', ...args].join(' '), {
        shell: true,
        stdio,
      })
    : spawnSync('supabase', args, { stdio })
if (result.error) console.error(result.error.message)
if (exclusions) {
  const output = result.stderr?.toString() ?? ''
  for (const line of output.split(/\r?\n/)) {
    if (
      line &&
      !/key|secret|token|password|postgres(?:ql)?:\/\/|sbp_/i.test(line)
    )
      console.error(line)
  }
  if (result.status === 0) console.log(`Perfil local ${action} iniciado.`)
}
process.exitCode = result.status ?? 1
