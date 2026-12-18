import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { App } from '../../app/App'
import { toCatalogEntries } from '../catalog/catalog'
import { fixtureCatalog } from '../catalog/fixtures'
import { ProductPurchase } from './ProductPurchase'

beforeAll(() => {
  // jsdom does not provide the native dialog methods. Chrome verifies native modality.
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = true
      },
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = false
      },
    },
  })
})

afterAll(() => {
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
})

const path = '/product/remera-essential'
beforeEach(() => window.localStorage.clear())

function open(url = path) {
  window.history.replaceState(null, '', url)
  render(<App />)
}

async function product() {
  await screen.findByRole('heading', { name: 'Remera Essential', level: 1 })
}

const add = () => screen.getByRole('button', { name: 'Agregar al carrito' })

test('abre la ficha desde la tarjeta de color de la Home y muestra la información comercial', async () => {
  open('/')
  const collection = await screen.findByRole('region', {
    name: 'Remeras premium de calce regular',
  })
  fireEvent.click(
    within(collection).getByRole('link', {
      name: /Remera Essential · Azul marino/,
    }),
  )
  await product()
  expect(screen.getByRole('button', { name: 'Azul marino' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(
    within(screen.getByRole('navigation', { name: 'Migas de pan' })).getByRole(
      'link',
      { name: 'Tienda' },
    ),
  ).toHaveAttribute('href', '/shop')
  expect(screen.getAllByText('$25.000')[0]).toBeVisible()
  expect(screen.getByText(/estampado DTF en el pecho/i)).toBeVisible()
  expect(screen.getByText(/Ahorrás \$15\.000 \(\$20\.000 c\/u\)/)).toBeVisible()
})

test('usa el primer color disponible ante un parámetro inválido y cambia las fotografías al seleccionar otro', async () => {
  open(path + '?color=inexistente')
  await product()
  expect(
    screen.getByRole('img', { name: 'Remera Essential Blanco' }),
  ).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Detalle del estampado' }))
  expect(
    screen.getByRole('img', { name: /referencia de terminación/ }),
  ).toBeVisible()
  expect(screen.getByText(/Fotografía de referencia compartida/)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Negro' }))
  expect(
    screen.getByRole('img', { name: 'Remera Essential Negro' }),
  ).toBeVisible()
  expect(window.location.search).toBe('?color=negro')
})

test('deshabilita combinaciones ausentes y reinicia el talle al cambiar el color', async () => {
  open(path + '?color=azul-marino')
  await product()
  expect(
    screen.getByRole('button', { name: 'S, no disponible' }),
  ).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'M' }))
  expect(screen.getByRole('button', { name: 'M' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  fireEvent.click(screen.getByRole('button', { name: 'Blanco' }))
  expect(
    screen.getByRole('button', { name: 'XXL, no disponible' }),
  ).toBeDisabled()
  expect(screen.getByRole('button', { name: 'M' })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
})

test('valida el talle y la cantidad, y abre el carrito tras agregar', async () => {
  open()
  await product()
  const input = screen.getByRole('spinbutton', { name: 'Cantidad' })
  expect(
    screen.getByRole('button', { name: 'Reducir cantidad' }),
  ).toBeDisabled()
  fireEvent.click(add())
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Seleccioná un talle disponible',
  )
  expect(screen.getByRole('button', { name: 'S' })).toHaveFocus()
  fireEvent.click(screen.getByRole('button', { name: 'M' }))
  fireEvent.click(screen.getByRole('button', { name: 'Aumentar cantidad' }))
  expect(input).toHaveValue(2)
  fireEvent.click(screen.getByRole('button', { name: 'Reducir cantidad' }))
  expect(input).toHaveValue(1)
  for (const invalid of ['', '0', '-1', '1.5', '9007199254740992']) {
    fireEvent.change(input, { target: { value: invalid } })
    fireEvent.click(add())
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Ingresá una cantidad entera',
    )
    expect(input).toHaveFocus()
  }
  fireEvent.change(input, { target: { value: '3' } })
  fireEvent.click(add())
  const cart = await screen.findByRole('dialog', { name: 'Tu carrito' })
  expect(within(cart).getByText('3 prendas')).toBeVisible()
  expect(within(cart).getByText('Blanco · Talle M')).toBeVisible()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('entrega el identificador de la variante validada al consumidor tipado', async () => {
  const [entry] = toCatalogEntries(await fixtureCatalog.listPublished())
  const onPurchase = vi.fn()
  render(<ProductPurchase entry={entry} onPurchase={onPurchase} />)
  fireEvent.click(add())
  expect(onPurchase).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'M' }))
  fireEvent.click(screen.getByRole('button', { name: 'Aumentar cantidad' }))
  fireEvent.click(add())
  expect(onPurchase).toHaveBeenCalledExactlyOnceWith({
    productId: 'fixture-essential',
    variantId: 'fixture-essential-blanco-m',
    quantity: 2,
  })
})

test.each([
  ['Guía de talles', 'Guía de talles'],
  ['Ampliar fotografía', 'Fotografía ampliada'],
])(
  'abre %s y devuelve el foco tras cerrar o cancelar',
  async (triggerLabel, dialogLabel) => {
    open()
    await product()
    const trigger = screen.getByRole('button', { name: triggerLabel })
    fireEvent.click(trigger)
    const dialog = screen.getByRole('dialog', { name: dialogLabel })
    const close = within(dialog).getByRole('button', { name: 'Cerrar' })
    expect(close).toHaveFocus()
    expect(within(dialog).getByRole('img')).toBeVisible()
    fireEvent.click(close)
    expect(dialog).not.toHaveAttribute('open')
    expect(trigger).toHaveFocus()
    fireEvent.click(trigger)
    fireEvent(dialog, new Event('cancel', { cancelable: true }))
    expect(dialog).not.toHaveAttribute('open')
    expect(trigger).toHaveFocus()
  },
)

test('muestra la página de producto inexistente', async () => {
  open('/product/inexistente')
  expect(
    await screen.findByRole('heading', { name: 'Página no encontrada' }),
  ).toBeVisible()
})

test('navega hacia el configurador del pack', async () => {
  open()
  await product()
  fireEvent.click(screen.getByRole('link', { name: 'Armar pack' }))
  expect(window.location.pathname).toBe('/pack')
  expect(
    await screen.findByRole('heading', { name: 'Armá tu pack x3' }),
  ).toBeVisible()
})
