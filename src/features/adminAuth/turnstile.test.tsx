import { act, fireEvent, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useTurnstile } from './turnstile'

const site = '1x00000000000000000000AA'
afterEach(() => {
  vi.unstubAllGlobals()
})

it('no solicita el widget sin configuración', () => {
  const { result } = renderHook(() => useTurnstile())
  expect(result.current.take()).toBeUndefined()
  expect(document.querySelector('script[src*="turnstile"]')).toBeNull()
})

it('reinicia una carga fallida y solo acepta un token vigente una vez', async () => {
  const node = document.createElement('div')
  const { result, unmount } = renderHook(() => useTurnstile(site))
  act(() => result.current.attach(node))
  const script = document.querySelector('script[src*="turnstile"]')
  expect(script).not.toBeNull()
  fireEvent.error(script!)
  await waitFor(() => expect(result.current.status).toBe('unavailable'))
  expect(script?.isConnected).toBe(false)

  const render = vi.fn(() => 'widget')
  const remove = vi.fn()
  vi.stubGlobal('turnstile', { render, reset: vi.fn(), remove })
  act(() => result.current.retry())
  await waitFor(() => expect(render).toHaveBeenCalledOnce())
  const options = render.mock.calls[0] as unknown as [
    HTMLElement,
    Record<string, (token?: string) => void>,
  ]
  act(() => options[1].callback('dummy-1'))
  expect(result.current.status).toBe('ready')
  act(() => options[1]['expired-callback']())
  expect(result.current.take()).toBeNull()
  act(() => result.current.retry())
  await waitFor(() => expect(render).toHaveBeenCalledTimes(2))
  const renewed = render.mock.calls[1] as unknown as typeof options
  act(() => renewed[1].callback('dummy-2'))
  act(() => expect(result.current.take()).toBe('dummy-2'))
  expect(result.current.take()).toBeNull()
  act(() => renewed[1].callback('dummy-2'))
  expect(result.current.take()).toBeNull()
  unmount()
  expect(remove).toHaveBeenCalledWith('widget')
  act(() => options[1].callback('late-token'))
  expect(result.current.take()).toBeNull()
})
