/* global URL */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

assert.deepEqual(process.argv.slice(2), ['--disposable'])
assert.ok(!existsSync('supabase/.temp/project-ref'))
const gateway = 'http://127.0.0.1:54321'
const origin = 'http://127.0.0.1:5173'
const db = 'supabase_db_seul-store-local'
const sql = (input) =>
  execFileSync(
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
    { input, encoding: 'utf8', timeout: 15_000 },
  ).trim()
assert.equal(
  sql('select catalog_demo_media_enabled from seul.store_settings where id=1;'),
  'f',
)
const keys = JSON.parse(
  execFileSync(
    process.execPath,
    ['node_modules/supabase/dist/supabase.js', 'status', '-o', 'json'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  ),
)
assert.match(keys.PUBLISHABLE_KEY, /^sb_publishable_/)
Object.assign(process.env, {
  VITE_DATA_MODE: 'supabase',
  VITE_SUPABASE_URL: gateway,
  VITE_SUPABASE_PUBLISHABLE_KEY: keys.PUBLISHABLE_KEY,
})

const server = await createServer({
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
})
await server.listen()
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  await page.route('https://res.cloudinary.com/**', (route) => route.abort())
  await page.addInitScript(() =>
    localStorage.setItem(
      'seul-store.cart',
      JSON.stringify({
        version: 1,
        lines: [{ productId: 'mock', variantId: 'mock', quantity: 1 }],
      }),
    ),
  )
  await page.goto(`${origin}/`)
  await page.locator('.product-card').first().waitFor()
  await page.locator('.public-image-placeholder').first().waitFor()
  assert.equal(await page.getByRole('link', { name: /Armar pack/ }).count(), 0)

  sql(
    'update seul.store_settings set catalog_demo_media_enabled=true where id=1;',
  )
  await page.goto(`${origin}/shop?q=azul&orden=za`)
  await page.getByText('1 resultados', { exact: true }).waitFor()
  await page.locator('.product-card img').first().waitFor()
  await page.locator('.product-card').first().click()
  assert.match(page.url(), /color=azul-marino/)
  await page.getByRole('heading', { name: 'Remera Essential' }).waitFor()
  await page.getByRole('button', { name: 'M', exact: true }).click()
  await page.getByText(/^(Disponible|Últimas unidades|Agotado)$/).waitFor()
  await page.getByRole('button', { name: 'Guía de talles' }).click()
  await page.getByRole('dialog').getByRole('table').waitFor()
  await page.keyboard.press('Escape')

  await page.goto(`${origin}/shop?page=2`)
  await page.getByText('No hay resultados en esta página.').waitFor()
  await page.getByRole('button', { name: 'Anterior' }).click()
  await page.locator('.product-card').first().waitFor()
  await page.goto(`${origin}/checkout`)
  await page
    .getByText(
      'Esta operación todavía no está disponible para el catálogo en línea.',
    )
    .waitFor()
  assert.equal(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem('seul-store.cart')).lines[0].productId,
    ),
    'mock',
  )

  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(`${origin}/shop`)
    await page.locator('.product-card').first().waitFor()
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `Ancho ${width}`,
    )
  }
  console.log(
    'OK: Chromium y PostgREST locales, paginación, ficha, talles, imágenes demo autorizadas y carrito aislado',
  )
} finally {
  sql(
    'update seul.store_settings set catalog_demo_media_enabled=false where id=1;',
  )
  await browser.close()
  await server.close()
}
