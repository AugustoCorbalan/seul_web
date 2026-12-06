import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../../app/App'
import { readCart, writeCart } from '../cart/cartStorage'
import { simulateCheckout } from './simulateCheckout'

vi.mock('./simulateCheckout', { spy: true })
const simulation = vi.mocked(simulateCheckout)
const productId = 'fixture-essential'
const variants = ['blanco-m', 'azul-marino-l', 'negro-xl'].map((suffix) => ({
  productId,
  variantId: `${productId}-${suffix}`,
  quantity: 1,
}))

beforeAll(() => {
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
beforeEach(() => {
  simulation.mockClear()
})

const open = (path: string) => {
  window.history.replaceState(null, '', path)
  return render(<App />)
}
const clickButton = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('button', { name }))
const clickLink = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('link', { name }))
const set = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label, { exact: true }), {
    target: { value },
  })
const selectPickup = () =>
  fireEvent.click(screen.getByRole('radio', { name: /Retiro presencial/ }))
const pay = () =>
  screen.getByRole('button', { name: /Continuar a Mercado Pago/ })
const fillContact = () => {
  set('Correo electrónico', 'ana@example.com')
  set('Nombre', 'Ana')
  set('Apellido', 'Pérez')
  set('Teléfono', '+54 (351) 555-0123')
}
const fillAddress = () => {
  set('Provincia', 'Córdoba')
  set('Localidad', 'Alta Gracia')
  set('Calle', 'Belgrano')
  set('Número', '100')
}
const total = (amount: string) =>
  expect(
    screen.getByText('Total', { exact: true }).closest('div'),
  ).toHaveTextContent(amount)
const cartPage = async () => {
  const drawer = await screen.findByRole('dialog', { name: 'Tu carrito' })
  fireEvent.click(within(drawer).getByRole('link', { name: 'Ver carrito' }))
}
const finish = async () => {
  fireEvent.click(pay())
  expect(await screen.findByText(/Simulación completada/)).toBeVisible()
}

test('carrito vacío y variantes restauradas inválidas bloquean el pago', async () => {
  const page = open('/checkout')
  expect(screen.getByText('Tu carrito está vacío.')).toBeVisible()
  expect(
    screen.queryByRole('button', { name: /Mercado Pago/ }),
  ).not.toBeInTheDocument()
  page.unmount()
  writeCart([{ ...variants[0], quantity: 99 }])
  open('/checkout')
  expect(await screen.findByText(/Ajustá o quitá las prendas/)).toBeVisible()
  expect(screen.getByRole('link', { name: 'Volver al carrito' })).toBeVisible()
  expect(simulation).not.toHaveBeenCalled()
})

test('A y E: Home, catálogo, ficha, carrito y compra individual con retiro', async () => {
  open('/')
  fireEvent.click(screen.getByRole('link', { name: /Ver colección/ }))
  const product = await screen.findByRole('link', {
    name: /Remera Essential · Blanco/,
  })
  fireEvent.click(product)
  await screen.findByRole('heading', { level: 1, name: 'Remera Essential' })
  set('Cantidad', '2.5')
  clickButton('M')
  clickButton('Agregar al carrito')
  expect(screen.getByRole('alert')).toHaveTextContent('cantidad entera')
  set('Cantidad', '1')
  clickButton('Agregar al carrito')
  await cartPage()
  selectPickup()
  clickLink(/Iniciar compra/)
  expect(await screen.findByText(/Prudencio Bustos 257/)).toBeVisible()
  expect(screen.queryByLabelText('Calle')).not.toBeInTheDocument()
  expect(screen.getByText('Sin costo', { exact: true })).toBeVisible()
  total('$25.000')
  fillContact()
  await finish()
  expect(simulation.mock.calls[0][0].delivery).toEqual({ method: 'pickup' })
  expect(readCart().lines).toEqual([variants[0]])
})

test('B y F: pack desde la Home, carrito restaurado, checkout y simulación', async () => {
  const page = open('/')
  clickLink(/Armar pack x3/)
  await screen.findByRole('heading', { name: /Armá tu pack/ })
  for (const [index, size] of ['M', 'L', 'XL'].entries()) {
    fireEvent.click(
      within(
        screen.getByRole('article', { name: `Remera 0${index + 1}` }),
      ).getByRole('button', { name: size }),
    )
  }
  clickButton('Agregar pack al carrito')
  await cartPage()
  page.unmount()
  open('/cart')
  expect(await screen.findByText('−$15.000')).toBeVisible()
  selectPickup()
  clickLink(/Iniciar compra/)
  await screen.findByRole('heading', { name: 'Resumen del pedido' })
  total('$60.000')
  fillContact()
  await finish()
  expect(simulation.mock.calls[0][0].items).toEqual(variants)
})

test('C: tres incorporaciones individuales reciben el mismo descuento que el pack', async () => {
  open('/product/remera-essential')
  await screen.findByRole('heading', { name: 'Remera Essential', level: 1 })
  clickButton('M')
  for (let i = 0; i < 3; i++) {
    clickButton('Agregar al carrito')
    const drawer = await screen.findByRole('dialog')
    expect(
      within(drawer).getByText(`${i + 1} ${i === 0 ? 'prenda' : 'prendas'}`),
    ).toBeVisible()
    if (i < 2) clickButton('Cerrar carrito')
  }
  await cartPage()
  selectPickup()
  clickLink(/Iniciar compra/)
  expect(await screen.findByText('−$15.000')).toBeVisible()
  total('$60.000')
})

test('D y G: reutiliza cotización, valida campos, invalida cambios de destino y calcula dos packs', async () => {
  writeCart(variants.map((line) => ({ ...line, quantity: 2 })))
  open('/cart')
  await screen.findByText('−$30.000')
  set('Código postal', '5186')
  clickButton('Calcular')
  clickLink(/Iniciar compra/)
  expect(await screen.findByText('Estimación simulada: $6.500.')).toBeVisible()
  expect(screen.getByLabelText('Código postal')).toHaveValue('5186')
  total('$126.500')
  fireEvent.click(pay())
  expect(await screen.findByText('Ingresá tu nombre.')).toBeVisible()
  expect(screen.getByLabelText('Correo electrónico')).toHaveFocus()
  fillContact()
  fillAddress()
  set('Correo electrónico', 'correo-invalido')
  fireEvent.click(pay())
  expect(
    await screen.findByText('Ingresá un correo electrónico válido.'),
  ).toBeVisible()
  expect(simulation).not.toHaveBeenCalled()
  fillContact()
  set('Localidad', 'Córdoba')
  expect(screen.getByText('Total parcial')).toBeVisible()
  fireEvent.click(pay())
  expect(
    await screen.findByText('Calculá el envío para continuar.'),
  ).toBeVisible()
  expect(screen.getByLabelText('Código postal')).toHaveFocus()
  clickButton('Calcular envío')
  total('$126.500')
  set('Código postal', '5000')
  expect(screen.getByText('Total parcial')).toBeVisible()
  clickButton('Calcular envío')
  await finish()
  expect(simulation.mock.calls[0][0]).toMatchObject({
    shippingQuoteId: 'demo-5000',
    delivery: { method: 'shipping', address: { city: 'Córdoba' } },
  })
})

test('indica procesamiento, ignora envíos simultáneos y permite reintentar un error', async () => {
  writeCart(variants)
  let reject!: (reason: Error) => void
  simulation.mockImplementationOnce(
    () =>
      new Promise((_, fail) => {
        reject = fail
      }),
  )
  open('/checkout')
  await screen.findByRole('heading', { name: 'Resumen del pedido' })
  selectPickup()
  fillContact()
  const form = pay().closest('form')!
  fireEvent.submit(form)
  fireEvent.submit(form)
  expect(await screen.findByText('Procesando la simulación…')).toBeVisible()
  expect(pay()).toBeDisabled()
  expect(simulation).toHaveBeenCalledTimes(1)
  reject(new Error('fixture error'))
  expect(await screen.findByText(/Volvé a intentar/)).toBeVisible()
  await waitFor(() => expect(pay()).toBeEnabled())
  await finish()
  expect(simulation).toHaveBeenCalledTimes(2)
  expect(readCart().lines).toEqual(variants)
  expect(
    JSON.stringify(window.localStorage.getItem('seul-store.cart')),
  ).not.toContain('ana@example.com')
})
