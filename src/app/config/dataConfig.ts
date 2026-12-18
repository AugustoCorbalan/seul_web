const publishableKey = /^sb_publishable_[A-Za-z0-9_-]+$/

function parseUrl(value: unknown) {
  if (typeof value !== 'string') return null
  try {
    return new URL(value)
  } catch {
    return null
  }
}

export type DataConfig =
  | { mode: 'mock' }
  | {
      mode: 'supabase'
      url: string
      publishableKey: string
      turnstileSiteKey?: string
    }

export function parseDataConfig(env: Record<string, unknown>): DataConfig {
  const mode = env.VITE_DATA_MODE ?? 'mock'
  if (mode !== 'mock' && mode !== 'supabase') {
    throw new Error('VITE_DATA_MODE debe ser mock o supabase.')
  }
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (
    key !== undefined &&
    key !== '' &&
    (typeof key !== 'string' || !publishableKey.test(key))
  ) {
    throw new Error(
      'VITE_SUPABASE_PUBLISHABLE_KEY debe contener una clave publicable.',
    )
  }
  if (mode === 'mock') return { mode }
  const siteKey = env.VITE_TURNSTILE_SITE_KEY
  if (
    siteKey !== undefined &&
    siteKey !== '' &&
    (typeof siteKey !== 'string' ||
      !/^[0-3]x[A-Za-z0-9_-]{18,28}$/.test(siteKey))
  ) {
    throw new Error(
      'VITE_TURNSTILE_SITE_KEY debe contener la clave pública del widget.',
    )
  }
  if (typeof key !== 'string' || !publishableKey.test(key)) {
    throw new Error('Falta VITE_SUPABASE_PUBLISHABLE_KEY.')
  }

  const url = parseUrl(env.VITE_SUPABASE_URL)
  const loopback =
    url && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (
    !url ||
    (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('VITE_SUPABASE_URL debe ser un origen HTTPS o HTTP local.')
  }
  return {
    mode,
    url: url.origin,
    publishableKey: key,
    ...(siteKey ? { turnstileSiteKey: siteKey } : {}),
  }
}
