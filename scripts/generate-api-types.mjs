import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { format, resolveConfig } from 'prettier'

const args = process.argv.slice(2)
if (args.length > 1 || (args.length === 1 && args[0] !== '--check')) {
  throw new Error('Uso: node scripts/generate-api-types.mjs [--check]')
}
if (existsSync('supabase/.temp/project-ref')) {
  throw new Error(
    'La generación requiere un entorno local sin proyecto vinculado.',
  )
}

const target = 'src/services/supabase/database.types.ts'
const types = execFileSync(
  process.execPath,
  [
    'node_modules/supabase/dist/supabase.js',
    'gen',
    'types',
    'typescript',
    '--schema',
    'api',
  ],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], timeout: 60_000 },
)
if (
  !types.includes('export type Database') ||
  !/\blist_categories\b/.test(types)
) {
  throw new Error('El CLI no devolvió el contrato esperado del esquema api.')
}
const generated = await format(types, {
  ...(await resolveConfig(target)),
  filepath: target,
})

if (args[0] === '--check') {
  if (readFileSync(target, 'utf8') !== generated) {
    throw new Error(
      'Los tipos de api cambiaron. Ejecutá npm run supabase:types.',
    )
  }
} else {
  writeFileSync(target, generated)
}
