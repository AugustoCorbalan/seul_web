import { useEffect, useRef, useState } from 'react'

interface WidgetOptions {
  sitekey: string
  size: 'flexible' | 'compact'
  language: 'es'
  'response-field': false
  'refresh-expired': 'manual'
  'refresh-timeout': 'manual'
  callback(token: string): void
  'expired-callback'(): void
  'timeout-callback'(): void
  'error-callback'(): void
  'unsupported-callback'(): void
}

interface Turnstile {
  render(element: HTMLElement, options: WidgetOptions): string
  remove(id: string): void
}

let loading: Promise<Turnstile> | undefined
function browserWidget(): Turnstile | undefined {
  return (window as Window & { turnstile?: Turnstile }).turnstile
}

function loadWidget() {
  if (loading) return loading
  const available = browserWidget()
  if (available) return Promise.resolve(available)
  loading = new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script')
    script.src =
      'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.async = true
    const timeout = window.setTimeout(fail, 12_000)
    function clean() {
      window.clearTimeout(timeout)
      script.onload = script.onerror = null
    }
    function fail() {
      clean()
      script.remove()
      loading = undefined
      reject(new Error('Turnstile no disponible.'))
    }
    script.onerror = fail
    script.onload = () => {
      const widget = browserWidget()
      if (!widget) {
        fail()
        return
      }
      clean()
      resolve(widget)
    }
    document.head.append(script)
  })
  return loading
}

export function useTurnstile(siteKey?: string) {
  const [container, attach] = useState<HTMLDivElement | null>(null)
  const token = useRef<string | null>(null)
  const consumed = useRef<string | null>(null)
  const [status, setStatus] = useState<
    'loading' | 'pending' | 'ready' | 'expired' | 'unavailable'
  >('loading')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!siteKey || !container) return
    let active = true
    let settled = false
    let widget: Turnstile | undefined
    let id: string | undefined
    function fail(state: 'expired' | 'unavailable') {
      if (!active) return
      settled = true
      token.current = null
      setStatus(state)
    }
    void loadWidget()
      .then((api) => {
        if (!active) return
        widget = api
        setStatus('pending')
        id = api.render(container, {
          sitekey: siteKey,
          size: container.clientWidth < 300 ? 'compact' : 'flexible',
          language: 'es',
          'response-field': false,
          'refresh-expired': 'manual',
          'refresh-timeout': 'manual',
          callback(value) {
            if (!active || settled || !value || value === consumed.current)
              return
            settled = true
            token.current = value
            setStatus('ready')
          },
          'expired-callback': () => fail('expired'),
          'timeout-callback': () => fail('expired'),
          'error-callback': () => fail('unavailable'),
          'unsupported-callback': () => fail('unavailable'),
        })
      })
      .catch(() => fail('unavailable'))
    return () => {
      active = false
      token.current = null
      if (id !== undefined) widget?.remove(id)
    }
  }, [siteKey, attempt, container])

  function take() {
    if (!siteKey) return undefined
    const value = token.current
    token.current = null
    if (value) {
      consumed.current = value
      setStatus('pending')
    }
    return value
  }
  function retry() {
    token.current = null
    setStatus('loading')
    setAttempt((value) => value + 1)
  }

  return { attach, status, retry, take, enabled: !!siteKey }
}
