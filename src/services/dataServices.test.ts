import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseDataConfig } from '../app/config/dataConfig'
import { createDataServices } from './dataServices'

const env = {
  VITE_DATA_MODE: 'supabase',
  VITE_SUPABASE_URL: 'http://127.0.0.1:54321/',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_only',
}
const config = parseDataConfig(env)
const categoryPage = {
  page: 1,
  pageSize: 20,
  total: 1,
  items: [{ name: 'Remeras', slug: 'remeras' }],
}

afterEach(() => vi.unstubAllGlobals())

describe('public data configuration', () => {
  it('defaults to mock and validates explicit Supabase configuration', () => {
    expect(parseDataConfig({})).toEqual({ mode: 'mock' })
    expect(config).toEqual({
      mode: 'supabase',
      url: 'http://127.0.0.1:54321',
      publishableKey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
    })
  })

  it.each([
    { VITE_DATA_MODE: 'invalid' },
    { VITE_SUPABASE_URL: undefined },
    { VITE_SUPABASE_URL: 'http://example.test' },
    { VITE_SUPABASE_URL: 'https://user:password@example.test' },
    { VITE_SUPABASE_URL: 'https://example.test/?secret=sample' },
    { VITE_SUPABASE_PUBLISHABLE_KEY: '' },
    { VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_test_only' },
    { VITE_SUPABASE_PUBLISHABLE_KEY: 'legacy.jwt.example' },
  ])('rejects incompatible settings %j', (overrides) => {
    expect(() => parseDataConfig({ ...env, ...overrides })).toThrow()
  })

  it('does not copy arbitrary environment variables or retain unused public options in mock', () => {
    expect(
      parseDataConfig({
        ...env,
        VITE_DATA_MODE: 'mock',
        VITE_SERVICE_ROLE_KEY: 'fixture',
        VITE_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
      }),
    ).toEqual({ mode: 'mock' })
  })

  it('only accepts a public Turnstile site key in Supabase mode', () => {
    const siteKey = '1x00000000000000000000AA'
    expect(
      parseDataConfig({ ...env, VITE_TURNSTILE_SITE_KEY: siteKey }),
    ).toMatchObject({ turnstileSiteKey: siteKey })
    expect(() =>
      parseDataConfig({
        ...env,
        VITE_TURNSTILE_SITE_KEY: '1x0000000000000000000000000000000AA',
      }),
    ).toThrow()
  })
})

describe('catalog adapters', () => {
  it('does not create a Supabase client in mock mode', async () => {
    const createClient = vi.fn(() => {
      throw new Error('unexpected client')
    })
    const services = createDataServices({ mode: 'mock' }, createClient)
    await expect(services.categories.list()).resolves.toEqual(categoryPage)
    await expect(services.catalog.listPublished()).resolves.not.toHaveLength(0)
    expect(createClient).not.toHaveBeenCalled()
  })

  it('uses the approved RPC and projects a validated response without unknown fields', async () => {
    const fetcher = vi.fn(async (url: string, options: RequestInit) => {
      expect(String(url)).toBe(
        'http://127.0.0.1:54321/rest/v1/rpc/list_categories',
      )
      expect(options.method).toBe('POST')
      expect(new Headers(options.headers).get('Content-Profile')).toBe('api')
      expect(new Headers(options.headers).get('apikey')).toBe(
        env.VITE_SUPABASE_PUBLISHABLE_KEY,
      )
      expect(JSON.parse(String(options.body))).toEqual({
        page: 1,
        page_size: 20,
      })
      return Response.json({
        ...categoryPage,
        items: [{ ...categoryPage.items[0], internal: 'not exposed' }],
      })
    })
    vi.stubGlobal('fetch', fetcher)
    const services = createDataServices(config)
    await expect(services.categories.list()).resolves.toEqual(categoryPage)
    await expect(services.catalog.listPublished()).rejects.toMatchObject({
      code: 'not_integrated',
    })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('rejects invalid pagination before issuing a request', async () => {
    const fetcher = vi.fn()
    vi.stubGlobal('fetch', fetcher)
    await expect(
      createDataServices(config).categories.list(1001, 20),
    ).rejects.toMatchObject({ code: 'invalid_pages' })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('distinguishes a malformed DTO from service failures without fallback', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ ...categoryPage, items: [{ name: 'Missing slug' }] }),
      )
      .mockResolvedValueOnce(
        Response.json({ message: 'private server error' }, { status: 503 }),
      )
      .mockRejectedValueOnce(new Error('private transport error'))
    vi.stubGlobal('fetch', fetcher)
    const repository = createDataServices(config).categories
    await expect(repository.list()).rejects.toMatchObject({
      code: 'invalid_response',
    })
    for (let attempt = 0; attempt < 2; attempt++) {
      await expect(repository.list()).rejects.toMatchObject({
        code: 'unavailable',
        message: 'El catálogo no está disponible en este momento.',
      })
    }
  })
})
