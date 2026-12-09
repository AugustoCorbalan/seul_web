import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const commands = new Map([
  ['reset', ['db', 'reset']],
  ['migrate', ['migration', 'up']],
  ['test', ['test', 'db', 'supabase/tests', '--network-id', 'seul-local']],
])

const args = commands.get(process.argv[2])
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

const result =
  process.platform === 'win32'
    ? spawnSync(['supabase.cmd', ...args].join(' '), {
        shell: true,
        stdio: 'inherit',
      })
    : spawnSync('supabase', args, { stdio: 'inherit' })
if (result.error) console.error(result.error.message)
process.exitCode = result.status ?? 1
