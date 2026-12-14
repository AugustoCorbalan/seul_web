import assert from 'node:assert/strict'
import { execFileSync, execSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'

assert.deepEqual(process.argv.slice(2), ['--disposable'])
assert.ok(!existsSync('supabase/.temp/project-ref'), 'Expected local project')
const project = 'seul-store-local'
const database = `supabase_db_${project}`
const endpoint = 'http://127.0.0.1:54321'
const docker = (args, input) =>
  execFileSync('docker', args, { input, encoding: 'utf8', timeout: 20000 })
const sql = (statement) =>
  docker(
    [
      'exec',
      '-i',
      database,
      'psql',
      '-XAtq',
      '-U',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    statement,
  ).trim()
const names = docker([
  'ps',
  '--filter',
  `name=${project}`,
  '--format',
  '{{.Names}}',
])
  .trim()
  .split(/\r?\n/)
assert.deepEqual(
  names.sort(),
  ['auth', 'db', 'inbucket', 'kong', 'rest'].map(
    (name) => `supabase_${name}_${project}`,
  ),
)
for (const container of JSON.parse(docker(['inspect', ...names]))) {
  assert.deepEqual(Object.keys(container.NetworkSettings.Networks), [
    'seul-local',
  ])
  assert.ok(!container.State.OOMKilled && container.RestartCount === 0)
  if (container.Name === `/supabase_rest_${project}`) {
    assert.ok(container.Config.Env.includes('PGRST_DB_SCHEMAS=api'))
    assert.ok(container.Config.Env.includes('PGRST_DB_EXTRA_SEARCH_PATH='))
  }
  if (container.State.Health)
    assert.equal(container.State.Health.Status, 'healthy')
  for (const binding of Object.values(container.NetworkSettings.Ports)
    .flat()
    .filter(Boolean))
    assert.ok(['127.0.0.1', '::1'].includes(binding.HostIp))
}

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
const {
  ANON_KEY: anon,
  PUBLISHABLE_KEY: publishable,
  SERVICE_ROLE_KEY: service,
} = keys
assert.ok(anon && publishable && service)

async function request(
  path,
  { key, token, method = 'GET', profile, body } = {},
) {
  const response = await fetch(endpoint + path, {
    method,
    headers: {
      ...(key && { apikey: key }),
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(profile && {
        [method === 'GET' ? 'Accept-Profile' : 'Content-Profile']: profile,
      }),
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  })
  return {
    status: response.status,
    body: await response.json().catch(() => null),
  }
}

const suffix = randomUUID().replaceAll('-', '')
const probe = `probe_${suffix}`
const hidden = `${probe}_hidden`
const email = `${probe}@example.test`
const password = randomUUID()
const publicClient = { key: publishable }
const legacy = { key: anon, token: anon }
const privileged = { key: service, token: service }
const rpc = (name, client, profile = 'api', body = {}) =>
  request(`/rest/v1/rpc/${name}`, {
    ...client,
    profile,
    method: 'POST',
    body,
  })

async function awaitProbe(status) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const result = await rpc(probe, publicClient)
    if (result.status === status) return result
    await delay(200)
  }
  assert.fail(`API probe did not reach HTTP ${status}`)
}

assert.equal(
  sql('select catalog_demo_media_enabled from seul.store_settings where id=1;'),
  'f',
)
try {
  assert.equal(
    (
      await rpc('get_product', publicClient, 'api', {
        slug: 'remera-essential',
      })
    ).body.photos.length,
    0,
  )
  sql(
    'update seul.store_settings set catalog_demo_media_enabled=true where id=1;',
  )
  assert.equal(
    (
      await request('/auth/v1/signup', {
        ...publicClient,
        method: 'POST',
        body: { email, password },
      })
    ).status,
    422,
    'public registration remains disabled',
  )
  const created = await request('/auth/v1/admin/users', {
    ...privileged,
    method: 'POST',
    body: { email, password, email_confirm: true },
  })
  assert.equal(created.status, 200)
  const session = await request('/auth/v1/token?grant_type=password', {
    ...publicClient,
    method: 'POST',
    body: { email, password },
  })
  assert.equal(session.status, 200)
  assert.equal(typeof session.body?.access_token, 'string')
  const authenticated = { key: publishable, token: session.body.access_token }

  for (const client of [publicClient, legacy, authenticated, {}]) {
    const list = await rpc('list_products', client, 'api', {
      page_size: 1,
      q: 'azul',
    })
    assert.equal(list.status, 200)
    assert.equal(list.body.total, 1)
    assert.deepEqual(Object.keys(list.body).sort(), [
      'items',
      'page',
      'pageSize',
      'total',
    ])
    assert.deepEqual(Object.keys(list.body.items[0]).sort(), [
      'category',
      'color',
      'currency',
      'featured',
      'image',
      'name',
      'priceMinor',
      'sizes',
      'slug',
    ])
    assert.equal(list.body.items[0].color.slug, 'azul-marino')
    assert.equal(
      list.body.items[0].image.reference,
      'demo:essential-azul-marino',
    )
    const detail = await rpc('get_product', client, 'api', {
      slug: 'remera-essential',
    })
    assert.equal(detail.status, 200)
    assert.deepEqual(Object.keys(detail.body).sort(), [
      'category',
      'collections',
      'comparePriceMinor',
      'currency',
      'description',
      'details',
      'featured',
      'name',
      'photos',
      'priceMinor',
      'sizeGuide',
      'slug',
      'variants',
    ])
    assert.deepEqual(Object.keys(detail.body.variants[0]).sort(), [
      'availability',
      'color',
      'id',
      'priceMinor',
      'size',
    ])
    assert.deepEqual(Object.keys(detail.body.photos[0]).sort(), [
      'alt',
      'caption',
      'colorSlug',
      'height',
      'label',
      'reference',
      'renditions',
      'role',
      'sortOrder',
      'variantId',
      'width',
    ])
    assert.equal(detail.body.variants.length, 20)
    assert.equal(detail.body.sizeGuide.measurements.length, 10)
  }
  for (const name of ['list_categories', 'list_collections']) {
    assert.equal((await rpc(name, legacy)).body.total, 1)
  }
  assert.deepEqual(
    await rpc('get_product', legacy, 'api', { slug: 'not-found' }),
    {
      status: 200,
      body: null,
    },
  )
  const malformed = await rpc('list_products', legacy, 'api', { page_size: 51 })
  assert.equal(malformed.status, 400)
  assert.equal(malformed.body.code, '22023')
  assert.equal((await rpc('list_products', privileged)).status, 403)
  assert.equal(
    (
      await rpc('list_products', {
        key: publishable,
        token: 'invalid.jwt.token',
      })
    ).status,
    401,
  )
  assert.equal(
    (
      await request('/rest/v1/rpc/list_products', {
        ...legacy,
        profile: 'api',
        method: 'PATCH',
        body: {},
      })
    ).status,
    405,
  )

  sql(`begin;
    update seul.store_settings set catalog_demo_media_enabled=false where id=1;
    create function api.${probe}() returns text language sql security invoker
      set search_path = pg_catalog as $$ select 'synthetic'::text $$;
    create function api.${hidden}() returns text language sql security invoker
      set search_path = pg_catalog as $$ select 'hidden'::text $$;
    grant execute on function api.${probe}() to anon;
    notify pgrst, 'reload schema';
    commit;`)
  assert.equal((await awaitProbe(200)).body, 'synthetic')
  assert.equal((await rpc(probe, legacy)).status, 200)
  assert.equal((await rpc(probe, authenticated)).status, 403)
  assert.equal((await rpc(probe, privileged)).status, 403)
  assert.equal(
    (await rpc(probe, { key: publishable, token: 'invalid.jwt.token' })).status,
    401,
  )
  // Kong forwards credential-less local REST requests as anon.
  assert.deepEqual(await rpc(probe, {}), { status: 200, body: 'synthetic' })
  assert.equal((await rpc(hidden, {})).status, 401)
  const root = await request('/rest/v1/', { ...legacy, profile: 'api' })
  assert.equal(root.status, 200)
  for (const name of [
    'list_products',
    'get_product',
    'list_categories',
    'list_collections',
  ])
    assert.ok(Object.hasOwn(root.body.paths, `/rpc/${name}`))
  assert.ok(Object.hasOwn(root.body.paths, `/rpc/${probe}`))
  assert.ok(!Object.hasOwn(root.body.paths, `/rpc/${hidden}`))
  for (const name of [hidden, 'dispatch_admin_credential']) {
    const result = await rpc(name, legacy)
    assert.equal(result.status, name === hidden ? 401 : 404)
    assert.ok(!JSON.stringify(result.body).includes('synthetic'))
  }
  for (const profile of [
    'seul',
    'auth',
    'storage',
    'public',
    'graphql_public',
  ]) {
    for (const client of [publicClient, authenticated, privileged]) {
      const result = await request('/rest/v1/', { ...client, profile })
      assert.equal(result.status, 406, profile)
      assert.equal(result.body.code, 'PGRST106')
    }
  }
  for (const client of [publicClient, authenticated, privileged]) {
    const denied = await rpc('dispatch_admin_credential', client, 'seul')
    assert.equal(denied.status, 406)
    assert.equal(denied.body.code, 'PGRST106')
  }
  const tables = sql(
    "select tablename from pg_tables where schemaname='seul' order by 1",
  ).split(/\r?\n/)
  assert.equal(tables.length, 18)
  for (const table of tables) {
    for (const client of [publicClient, authenticated, privileged]) {
      assert.equal(
        (await request(`/rest/v1/${table}`, { ...client, profile: 'seul' }))
          .status,
        406,
      )
      assert.equal(
        (await request(`/rest/v1/${table}`, { ...client, profile: 'api' }))
          .status,
        404,
      )
    }
  }
  const graphql = await request('/graphql/v1', {
    ...legacy,
    method: 'POST',
    body: { query: '{ __typename }' },
  })
  assert.ok(
    graphql.status >= 400 && !graphql.body?.data,
    'GraphQL cannot query the database',
  )
  sql(`revoke execute on function api.${probe}() from anon;`)
  assert.equal((await rpc(probe, publicClient)).status, 401)
  assert.equal((await rpc(probe, {})).status, 401)
  console.log(
    'OK API: esquema, perfiles, OpenAPI, GraphQL, 18 tablas privadas, credenciales y revocación',
  )
} finally {
  sql(`begin;
    drop function if exists api.${probe}();
    drop function if exists api.${hidden}();
    delete from auth.users where email = '${email}';
    notify pgrst, 'reload schema';
    commit;`)
  assert.equal(
    sql(`select (select count(*) from auth.users where email = '${email}') +
    (select count(*) from pg_proc where pronamespace='api'::regnamespace and proname in ('${probe}','${hidden}'))`),
    '0',
  )
}
assert.equal((await awaitProbe(404)).body.code, 'PGRST202')
