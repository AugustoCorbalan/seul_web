import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { AdminSessionBoundary } from './AdminBoundary'
import { createAdminSessionStore } from './adminSessionStore'
import type {
  AdminCredential,
  AdminSessionAdapter,
  Membership,
} from '../../services/supabase/adminSession'

const credential = (userId: string, token = userId): AdminCredential => ({
  userId,
  token,
  expiresAt: Date.now() + 60_000,
})
const owner = {
  state: 'active',
  role: 'owner',
  id: '114ca830-4f04-473a-be47-6732877eb04f',
  permissions: ['members:read'],
} satisfies Membership

function setup(initial: AdminCredential | null = null) {
  let listener: ((session: AdminCredential | null) => void) | undefined
  const unsubscribe = vi.fn(() => {
    listener = undefined
  })
  const adapter = {
    restore: vi.fn(async () => initial),
    subscribe: vi.fn((callback: NonNullable<typeof listener>) => {
      listener = callback
      return unsubscribe
    }),
    signIn: vi.fn(async () => credential('first')),
    signOut: vi.fn(async () => {}),
    inspect: vi.fn<AdminSessionAdapter['inspect']>().mockResolvedValue(owner),
    dispose: vi.fn(async () => {}),
  }
  const load = vi.fn(async () => adapter)
  return {
    adapter,
    load,
    unsubscribe,
    store: createAdminSessionStore(load),
    emit: (session: AdminCredential | null) => listener?.(session),
  }
}

function mount(
  store: ReturnType<typeof createAdminSessionStore>,
  path = '/admin/team',
  enabled = true,
) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/admin"
          element={<AdminSessionBoundary store={store} enabled={enabled} />}
        >
          <Route index element={<h1>Panel privado</h1>} />
          <Route path="team" element={<h1>Equipo privado</h1>} />
          <Route path="login" element={<h1>Destino de inicio</h1>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('sesión administrativa', () => {
  it('espera la autorización, restaura la sesión y desmonta la suscripción', async () => {
    const { store, adapter, unsubscribe } = setup(credential('first'))
    const view = mount(store)
    expect(screen.getByRole('status')).toHaveTextContent('Verificando')
    expect(screen.queryByText('Equipo privado')).not.toBeInTheDocument()
    await screen.findByRole('heading', { name: 'Equipo privado' })
    view.unmount()
    expect(unsubscribe).toHaveBeenCalledOnce()
    expect(adapter.dispose).toHaveBeenCalledOnce()
  })

  it('inicia sesión desde la guarda y regresa solo a una ruta aprobada', async () => {
    const { store, adapter } = setup()
    mount(store)
    fireEvent.change(await screen.findByLabelText('Correo electrónico'), {
      target: { value: 'owner@example.test' },
    })
    fireEvent.change(screen.getByLabelText('Contraseña'), {
      target: { value: 'synthetic' },
    })
    const form = screen
      .getByRole('button', { name: 'Ingresar' })
      .closest('form')
    if (!form) throw new Error('Falta el formulario de inicio de sesión')
    fireEvent.submit(form)
    expect(adapter.signIn).toHaveBeenCalledWith(
      'owner@example.test',
      'synthetic',
    )
    await screen.findByRole('heading', { name: 'Equipo privado' })
  })

  it.each([
    'none',
    'inactive',
    'revoked',
    'invited',
    'mfa_required',
    'recover_mfa',
  ] as const)('no concede acceso para %s', async (state) => {
    const { store, adapter } = setup(credential('first'))
    adapter.inspect.mockResolvedValue({ state })
    mount(store)
    await waitFor(() =>
      expect(store.snapshot().kind).toBe(
        ['none', 'inactive', 'revoked'].includes(state) ? 'denied' : 'limited',
      ),
    )
    expect(screen.queryByText('Equipo privado')).not.toBeInTheDocument()
  })

  it('distingue la sesión vencida y los fallos temporales', async () => {
    const expired = setup({ ...credential('first'), expiresAt: 1 })
    const view = mount(expired.store, '/admin/login')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'La sesión venció',
    )
    expect(expired.adapter.inspect).not.toHaveBeenCalled()
    view.unmount()
    const temporary = setup(credential('first'))
    temporary.adapter.inspect.mockRejectedValue(new TypeError('red'))
    mount(temporary.store)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo verificar',
    )
    expect(
      screen.getByRole('button', { name: 'Reintentar' }),
    ).toBeInTheDocument()
  })

  it('revalida el token renovado y retira el acceso a equipo tras un cambio de rol', async () => {
    const { store, adapter, emit } = setup(credential('first'))
    mount(store)
    await screen.findByText('Equipo privado')
    adapter.inspect.mockResolvedValue({
      ...owner,
      role: 'operator',
      permissions: [],
    })
    act(() => emit(credential('first', 'new-token')))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Acceso administrativo denegado',
    )
    expect(adapter.inspect.mock.calls.at(-1)?.[0].token).toBe('new-token')
  })

  it('cancela y elimina la caché privada al cerrar sesión y preserva la pública', async () => {
    const { store, adapter, emit } = setup(credential('first'))
    const publicCache = new QueryClient()
    publicCache.setQueryData(['catalog'], 'public')
    mount(store)
    await screen.findByText('Equipo privado')
    const state = store.snapshot()
    if (state.kind !== 'authorized') throw new Error('Falta autorización')
    state.cache.setQueryData(['member'], 'private')
    let signal: AbortSignal | undefined
    const pending = state.cache
      .fetchQuery({
        queryKey: ['private'],
        queryFn: ({ signal: querySignal }) => {
          signal = querySignal
          return new Promise(() => {})
        },
      })
      .catch(() => {})
    await act(async () => {
      await store.signOut()
    })
    await pending
    expect(signal?.aborted).toBe(true)
    expect(state.cache.getQueryCache().getAll()).toHaveLength(0)
    expect(publicCache.getQueryData(['catalog'])).toBe('public')
    expect(adapter.signOut).toHaveBeenCalledOnce()
    act(() => emit(credential('first', 'late-refresh')))
    expect(
      await screen.findByLabelText('Correo electrónico'),
    ).toBeInTheDocument()
  })

  it('no reutiliza una verificación tardía de otra identidad', async () => {
    const { store, adapter, emit } = setup(credential('first'))
    let finish: (value: Membership) => void = () => {}
    adapter.inspect.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    mount(store)
    await waitFor(() => expect(adapter.inspect).toHaveBeenCalledOnce())
    adapter.inspect.mockResolvedValue({ state: 'none' })
    act(() => emit(credential('second')))
    await screen.findByRole('alert')
    await act(async () => finish(owner))
    expect(adapter.inspect.mock.calls[0][1].aborted).toBe(true)
    expect(screen.queryByText('Equipo privado')).not.toBeInTheDocument()
  })

  it('no crea el adaptador si el entorno no habilita la autenticación', async () => {
    const { store, load } = setup()
    mount(store, '/admin', false)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'no está disponible',
    )
    expect(load).not.toHaveBeenCalled()
  })

  it('descarta una restauración anterior a un cierre de sesión notificado', async () => {
    const { store, adapter, emit } = setup()
    let finish: (session: AdminCredential) => void = () => {}
    adapter.restore.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const stop = store.start(true)
    await waitFor(() => expect(adapter.restore).toHaveBeenCalledOnce())
    emit(null)
    finish(credential('old'))
    await waitFor(() => expect(store.snapshot().kind).toBe('signed_out'))
    expect(adapter.inspect).not.toHaveBeenCalled()
    stop()
  })

  it('acota la revalidación automática si una operación privada sigue denegada', async () => {
    const { store, adapter } = setup(credential('first'))
    mount(store)
    await screen.findByText('Equipo privado')
    const rejectQuery = async () => {
      const state = store.snapshot()
      if (state.kind !== 'authorized') throw new Error('Falta autorización')
      await act(async () => {
        await state.cache
          .fetchQuery({
            queryKey: ['private'],
            queryFn: async () => {
              throw { status: 403 }
            },
          })
          .catch(() => {})
      })
    }
    await rejectQuery()
    await screen.findByText('Equipo privado')
    await rejectQuery()
    expect(adapter.inspect).toHaveBeenCalledTimes(2)
  })

  it('descarta un destino de retorno externo', async () => {
    const { store } = setup(credential('first'))
    render(
      <MemoryRouter
        initialEntries={[
          { pathname: '/admin/login', state: { from: '//example.test' } },
        ]}
      >
        <Routes>
          <Route
            path="/admin"
            element={<AdminSessionBoundary store={store} enabled />}
          >
            <Route index element={<h1>Panel privado</h1>} />
            <Route path="login" element={<p>Entrada</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
    expect(
      await screen.findByRole('heading', { name: 'Panel privado' }),
    ).toBeInTheDocument()
  })

  it('evita reabrir el panel si finaliza un desafío al cerrar sesión', async () => {
    const { adapter, store, emit } = setup(credential('first'))
    let settle: () => void = () => {}
    const pending = new Promise<void>((resolve) => {
      settle = resolve
    })
    Object.assign(adapter, { flows: { verify: () => pending } })
    mount(store)
    await screen.findByText('Equipo privado')
    const verification = store
      .verifyFactor('fixture', '123456')
      .catch((error) => error)
    let logout: Promise<void> | undefined
    act(() => {
      logout = store.signOut()
    })
    act(() => emit(credential('first', 'late-mfa')))
    expect(screen.queryByText('Equipo privado')).not.toBeInTheDocument()
    expect(adapter.signOut).not.toHaveBeenCalled()
    await act(async () => {
      settle()
      await logout
    })
    expect(await verification).toMatchObject({ name: 'AbortError' })
    expect(adapter.signOut).toHaveBeenCalledOnce()
    expect(
      await screen.findByLabelText('Correo electrónico'),
    ).toBeInTheDocument()
  })
})
