import { afterEach, expect, it, vi } from 'vitest'
import {
  currentInvitation,
  forgetInvitation,
  parseInvitation,
  parseRecovery,
  rememberInvitation,
} from './adminCallbacks'

const id = '114ca830-4f04-473a-be47-6732877eb04f'
const proof = 'a'.repeat(64)

afterEach(() => {
  forgetInvitation()
  vi.useRealTimers()
})

it('solo acepta identificador y comprobante bien formados en la invitación', () => {
  const hash = `#invitation=${id}&proof=${proof}`
  expect(parseInvitation(hash)).toEqual({ targetId: id, proof })
  expect(parseInvitation(`${hash}&proof=${proof}`)).toBeNull()
  expect(parseInvitation(`${hash}&redirect=https://example.test`)).toBeNull()
  expect(parseInvitation(`#invitation=${id}&proof=malformed`)).toBeNull()
})

it('solo admite el código PKCE esperado en el callback de recuperación', () => {
  expect(parseRecovery(`?code=${id}`, '')).toEqual({ code: id })
  expect(parseRecovery(`?code=${id}&code=${id}`, '')).toBeNull()
  expect(parseRecovery(`?code=${id}&next=//example.test`, '')).toBeNull()
  expect(parseRecovery(`?code=${id}`, '#access_token=example')).toBeNull()
  expect(parseRecovery('?error_code=otp_expired', '')).toBeNull()
})

it('reemplaza el comprobante local y retira intenciones antiguas de la pestaña', () => {
  vi.useFakeTimers()
  const start = Date.now()
  rememberInvitation({ targetId: id, proof })
  rememberInvitation({ targetId: id, proof: 'b'.repeat(64) })
  expect(currentInvitation()?.proof).toBe('b'.repeat(64))
  vi.setSystemTime(start + 60 * 60 * 1000)
  expect(currentInvitation()).toBeNull()
  expect(sessionStorage.getItem('seul-invitation-intent')).toBeNull()
})
