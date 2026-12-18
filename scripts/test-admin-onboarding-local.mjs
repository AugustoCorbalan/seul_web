/* global AbortSignal, URL, fetch */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHmac, randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const mediaFixture = process.argv[3] === '--media-fixture'
assert.deepEqual(
  process.argv.slice(2),
  mediaFixture ? ['--disposable', '--media-fixture'] : ['--disposable'],
)
const origin = 'http://127.0.0.1:5173'
const gateway = 'http://127.0.0.1:54321'
const stubCaptcha = process.env.SEUL_TEST_TURNSTILE_STUB === '1'
const transported = new Set()
const sql = (statement) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      'supabase_db_seul-store-local',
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
      timeout: 15_000,
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  ).trim()
assert.equal(
  sql(
    'select (select count(*) from auth.users)+(select count(*) from seul.admin_members)',
  ),
  '0',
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
  ...(stubCaptcha
    ? { VITE_TURNSTILE_SITE_KEY: '1x00000000000000000000AA' }
    : {}),
  VITE_DATA_MODE: 'supabase',
  VITE_SUPABASE_URL: gateway,
  VITE_SUPABASE_PUBLISHABLE_KEY: keys.PUBLISHABLE_KEY,
})

const owner = {
  email: `owner-${randomUUID()}@example.test`,
  password: randomUUID(),
}
const invitee = {
  email: `invitee-${randomUUID()}@example.test`,
  password: randomUUID(),
}
const signup = await fetch(`${gateway}/auth/v1/admin/users`, {
  method: 'POST',
  headers: {
    apikey: keys.SERVICE_ROLE_KEY,
    Authorization: `Bearer ${keys.SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ ...owner, email_confirm: true }),
})
assert.ok(signup.ok, 'Could not create the synthetic owner')
const { id } = await signup.json()
assert.ok(/^[a-f0-9-]{36}$/.test(id))
sql(`select seul.bootstrap_admin_owner('${id}','${randomUUID()}');`)

async function mailLink(email, match) {
  const mailbox = 'http://127.0.0.1:54324'
  for (let attempt = 0; attempt < 20; attempt++) {
    const response = await fetch(
      `${mailbox}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
      { signal: AbortSignal.timeout(5000) },
    )
    assert.ok(response.ok)
    const { messages } = await response.json()
    for (const message of messages ?? []) {
      const detail = await fetch(
        `${mailbox}/api/v1/message/${encodeURIComponent(message.ID)}`,
      )
      assert.ok(detail.ok)
      const { Text, HTML } = await detail.json()
      for (const text of [Text, HTML]) {
        for (const raw of text?.match(/https?:\/\/[^\s"'<>]+/g) ?? []) {
          const url = new URL(raw.replaceAll('&amp;', '&'))
          if ([origin, gateway].includes(url.origin) && match(url))
            return url.href
        }
      }
    }
    await delay(500)
  }
  throw new Error('Expected synthetic mail did not arrive')
}

function totp(secret) {
  const bits = [...secret.replace(/=+$/, '')]
    .map((c) =>
      'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
        .indexOf(c)
        .toString(2)
        .padStart(5, '0'),
    )
    .join('')
  const key = Buffer.from(
    (bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)),
  )
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)))
  const digest = createHmac('sha1', key).update(counter).digest()
  return String(
    (digest.readUInt32BE(digest.at(-1) & 15) & 0x7fffffff) % 1000000,
  ).padStart(6, '0')
}

async function login(page, { email, password }) {
  await page.locator('#admin-email').fill(email)
  await page.locator('#admin-password').fill(password)
  await page.getByRole('button', { name: 'Ingresar' }).click()
  await page.getByRole('link', { name: 'Continuar', exact: true }).waitFor()
}

async function setupTotp(page) {
  await page.goto(`${origin}/admin/mfa/setup`)
  await page.getByRole('button', { name: 'Generar código QR' }).click()
  await page
    .getByRole('img', { name: 'Código QR para configurar TOTP' })
    .waitFor()
  await page.getByText('Configurar manualmente', { exact: true }).click()
  const secret = await page.locator('details code').textContent()
  assert.ok(/^[A-Z2-7]+=*$/.test(secret ?? ''))
  await page.locator('input[name=code]').fill(totp(secret))
  await page.getByRole('button', { name: 'Verificar código' }).click()
  await page.waitForFunction(() => {
    const token = JSON.parse(
      sessionStorage.getItem('seul-admin-session') ?? 'null',
    )?.access_token
    return (
      token &&
      JSON.parse(
        atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')),
      ).aal === 'aal2'
    )
  })
  return secret
}

const server = await createServer({
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
})
await server.listen()
const browser = await chromium.launch()
async function newPage() {
  const page = await browser.newPage()
  if (!stubCaptcha) return page
  await page.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `window.turnstile = { render(_element, options) { queueMicrotask(() => options.callback('SEUL.DUMMY.TOKEN.LOCAL')); return 'fixture'; }, remove() {} };`,
    }),
  )
  page.on('request', (request) => {
    if (
      request.method() !== 'POST' ||
      !request.url().startsWith(`${gateway}/auth/v1/`)
    )
      return
    const url = new URL(request.url())
    if (
      request.postDataJSON()?.gotrue_meta_security?.captcha_token !==
      'SEUL.DUMMY.TOKEN.LOCAL'
    )
      return
    if (url.pathname.endsWith('/recover')) transported.add('recover')
    if (url.searchParams.get('grant_type') === 'password')
      transported.add('login')
  })
  return page
}
try {
  const ownerPage = await newPage()
  await ownerPage.goto(`${origin}/admin/team`)
  await login(ownerPage, owner)
  const ownerSecret = await setupTotp(ownerPage)
  await ownerPage.goto(`${origin}/admin/team`)
  await ownerPage.locator('input[name=email]').fill(invitee.email)
  await ownerPage
    .getByRole('button', { name: 'Enviar invitación', exact: true })
    .click()
  await ownerPage.getByText('Operación confirmada.', { exact: true }).waitFor()
  const invitation = await mailLink(
    invitee.email,
    (url) => url.pathname === '/admin/accept-invitation',
  )
  const invitationRow = ownerPage
    .getByRole('listitem')
    .filter({ hasText: invitee.email })
  await invitationRow
    .getByRole('button', { name: 'Reenviar invitación' })
    .click()
  const latest = await mailLink(
    invitee.email,
    (url) =>
      url.pathname === '/admin/accept-invitation' && url.href !== invitation,
  )

  const member = await newPage()
  await member.goto(invitation)
  await member.locator('input[name=email]').fill(invitee.email)
  assert.equal(new URL(member.url()).hash, '')
  await member.getByRole('button', { name: 'Enviar enlace' }).click()
  const recovery = await mailLink(
    invitee.email,
    (url) => url.pathname === '/auth/v1/verify',
  )
  await member.goto(recovery)
  await member.locator('input[name=password]').fill(invitee.password)
  await member.locator('input[name=confirmation]').fill(invitee.password)
  assert.equal(new URL(member.url()).search, '')
  await member.getByRole('button', { name: 'Guardar contraseña' }).click()
  await member
    .getByRole('link', { name: 'Continuar al inicio de sesión' })
    .click()
  await member.locator('#admin-email').fill(invitee.email)
  await member.locator('#admin-password').fill(invitee.password)
  await member.getByRole('button', { name: 'Ingresar' }).click()
  await member
    .getByRole('link', { name: 'Configurar o verificar TOTP' })
    .waitFor()
  await setupTotp(member)
  await member.getByRole('link', { name: 'Continuar a la invitación' }).click()
  await member.getByRole('button', { name: 'Aceptar invitación' }).click()
  await member.getByRole('alert').waitFor()
  await member.goto(latest)
  await member.getByRole('button', { name: 'Aceptar invitación' }).click()
  await member.waitForURL(`${origin}/admin`)
  await member.locator('.admin-sidebar').waitFor()
  assert.equal(
    await member.evaluate(() =>
      sessionStorage.getItem('seul-invitation-intent'),
    ),
    null,
  )

  const cancelled = `cancel-${randomUUID()}@example.test`
  await ownerPage.locator('input[name=email]').fill(cancelled)
  await ownerPage
    .getByRole('button', { name: 'Enviar invitación', exact: true })
    .click()
  const cancelledRow = ownerPage
    .getByRole('listitem')
    .filter({ hasText: cancelled })
  await cancelledRow
    .getByRole('button', { name: 'Cancelar invitación' })
    .click()
  await cancelledRow.waitFor({ state: 'detached' })

  await ownerPage
    .getByRole('link', { name: 'Verificar TOTP para operaciones sensibles' })
    .click()
  // A provider may reject reuse of a code in the same 30-second slot.
  await delay(30_000 - (Date.now() % 30_000) + 200)
  await ownerPage.locator('input[name=code]').fill(totp(ownerSecret))
  const verify = ownerPage.waitForResponse(
    (response) => response.url().endsWith('/verify') && response.ok(),
  )
  await ownerPage.getByRole('button', { name: 'Verificar código' }).click()
  await verify
  await ownerPage.getByRole('link', { name: 'Volver a Equipo' }).click()
  await invitationRow
    .getByRole('button', { name: 'Preparar recuperación de MFA' })
    .click()
  await invitationRow.getByRole('checkbox').check()
  await invitationRow
    .getByRole('button', { name: 'Autorizar recuperación de MFA' })
    .click()
  const confirmedRecovery = ownerPage.getByText(
    /Recuperación autorizada\. Referencia/,
  )
  const reference = (await confirmedRecovery.textContent())?.match(
    /[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/,
  )?.[0]
  assert.ok(reference, 'Recovery reference not displayed')

  const recoveryPage = await newPage()
  await recoveryPage.goto(`${origin}/admin/login`)
  await login(recoveryPage, invitee)
  await recoveryPage
    .getByText('La recuperación del segundo factor está pendiente.', {
      exact: true,
    })
    .waitFor()
  await setupTotp(recoveryPage)
  await recoveryPage.getByLabel('Referencia de recuperación').fill(reference)
  await recoveryPage
    .getByRole('button', { name: 'Completar recuperación de MFA' })
    .click()
  await recoveryPage.locator('.admin-sidebar').waitFor()
  if (mediaFixture) {
    await ownerPage.goto(`${origin}/admin/media`)
    await ownerPage
      .locator('input[type=file]')
      .setInputFiles('assets/products/essential-blanco.webp')
    await ownerPage.getByRole('checkbox').check()
    await ownerPage
      .getByRole('button', { name: 'Validar y simular carga' })
      .click()
    const file = ownerPage
      .getByRole('listitem')
      .filter({ hasText: 'essential-blanco.webp' })
    await file.getByRole('button', { name: 'Simular publicación' }).click()
    await file.filter({ hasText: 'published' }).waitFor()
    await ownerPage
      .getByRole('link', { name: 'Verificar TOTP para borrado' })
      .click()
    await ownerPage.getByRole('link', { name: 'Volver a Multimedia' }).click()
    await ownerPage.getByRole('button', { name: 'Simular borrado' }).click()
    await ownerPage
      .getByRole('listitem')
      .filter({ hasText: 'deleted' })
      .waitFor()
    await recoveryPage.goto(`${origin}/admin/media`)
    await recoveryPage.getByRole('heading', { name: 'Multimedia' }).waitFor()
    assert.equal(await recoveryPage.locator('input[type=file]').count(), 0)
    console.log('OK: Edge multimedia sintética, reingreso y roles del panel')
  }
  console.log(
    'OK: Chromium, Mailpit, reenvío, rechazo de comprobante reemplazado, cancelación, TOTP, AAL2, reautenticación y recuperación de MFA',
  )
  if (stubCaptcha) {
    assert.deepEqual([...transported].sort(), ['login', 'recover'])
    console.log(
      'OK: widget sintético en Chromium y token transportado por el SDK a GoTrue',
    )
  }
} finally {
  await browser.close()
  await server.close()
}
