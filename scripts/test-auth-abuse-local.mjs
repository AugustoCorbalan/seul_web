/* global AbortSignal, fetch */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'

const enforced = process.argv[2] === '--captcha-required'
assert.deepEqual(process.argv.slice(2), [
  enforced ? '--captcha-required' : '--disposable',
])
assert.ok(!existsSync('supabase/.temp/project-ref'))
const origin = 'http://127.0.0.1:54321/auth/v1'
const keys = JSON.parse(
  execFileSync(
    process.execPath,
    ['node_modules/supabase/dist/supabase.js', 'status', '-o', 'json'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  ),
)
assert.match(keys.PUBLISHABLE_KEY, /^sb_publishable_/)
const email = `rate-${randomUUID()}@example.test`
const password = randomUUID()
const request = (path, body, privileged = false, method = 'POST') =>
  fetch(origin + path, {
    method,
    headers: {
      apikey: privileged ? keys.SERVICE_ROLE_KEY : keys.PUBLISHABLE_KEY,
      'Content-Type': 'application/json',
      ...(privileged
        ? { Authorization: `Bearer ${keys.SERVICE_ROLE_KEY}` }
        : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
    redirect: 'error',
  })

if (enforced) {
  // Missing tokens are rejected by GoTrue before it calls Siteverify.
  for (const [path, body] of [
    ['/token?grant_type=password', { email, password }],
    ['/recover', { email }],
  ]) {
    const response = await request(path, body)
    assert.equal(response.status, 400)
    const data = await response.json()
    assert.equal(data.error_code, 'captcha_failed')
  }
  console.log(
    'OK: GoTrue rechaza login y recuperación sin CAPTCHA cuando está habilitado',
  )
} else {
  const user = await request(
    '/admin/users',
    { email, password, email_confirm: true },
    true,
  )
  assert.ok(user.ok, 'No se pudo crear el usuario sintético')
  const { id } = await user.json()
  assert.match(id, /^[a-f0-9-]{36}$/)
  try {
    const login = await request('/token?grant_type=password', {
      email,
      password,
    })
    assert.ok(login.ok, 'Falló el login normal')
    const session = await login.json()
    const attempts = []
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await request('/recover', { email })
      attempts.push(response)
      if (response.status === 429) break
    }
    assert.ok(
      attempts.some((response) => response.status === 429),
      'Se esperaba un 429 nativo en recuperación',
    )
    const refreshed = await request('/token?grant_type=refresh_token', {
      refresh_token: session.refresh_token,
    })
    assert.ok(refreshed.ok, 'La renovación legítima debe continuar')
    const next = await refreshed.json()
    assert.ok(
      next.refresh_token && next.refresh_token !== session.refresh_token,
    )
    console.log('OK: login, 429 nativo en recuperación y renovación legítima')
  } finally {
    const deleted = await request(
      '/admin/users/' + id,
      undefined,
      true,
      'DELETE',
    )
    assert.ok(deleted.ok, 'No se pudo eliminar el usuario sintético')
  }
}
