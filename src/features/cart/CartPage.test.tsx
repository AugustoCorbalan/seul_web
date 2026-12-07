import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { App } from '../../app/App'
import { writeCart } from './cartStorage'

const productId = 'fixture-essential'
const white = { productId, variantId: `${productId}-blanco-m`, quantity: 1 }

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
beforeEach(() => window.localStorage.clear())

function open(path = '/cart') {
  window.history.replaceState(null, '', path)
  return render(<App />)
}

const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('button', { name }))

test('muestra vacío, contiene el foco y lo restaura al cancelar el panel', () => {
  open()
  const trigger = screen.getByRole('button', { name: 'Carrito' })
  trigger.focus()
  fireEvent.click(trigger)
  const dialog = screen.getByRole('dialog')
  const close = within(dialog).getByRole('button', { name: 'Cerrar carrito' })
  const last = within(dialog).getByRole('link', { name: /Ver colección/ })
  expect(close).toHaveFocus()
  fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })
  expect(last).toHaveFocus()
  fireEvent.keyDown(last, { key: 'Tab' })
  expect(close).toHaveFocus()
  fireEvent(dialog, new Event('cancel', { cancelable: true }))
  expect(trigger).toHaveFocus()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByText('Tu carrito está vacío.')).toBeVisible()
})

test('sincroniza ficha, panel, navbar y página, y restaura al montar nuevamente', async () => {
  const app = open('/product/remera-essential')
  await screen.findByRole('heading', { name: 'Remera Essential', level: 1 })
  click('M')
  click('Agregar al carrito')
  const dialog = await screen.findByRole('dialog', { name: 'Tu carrito' })
  const row = within(dialog)
  expect(row.getByText('SEÚL')).toBeVisible()
  expect(row.getByText('1 prenda')).toBeVisible()
  fireEvent.click(
    row.getByRole('button', { name: /Aumentar cantidad de Remera Essential/ }),
  )
  expect(
    screen.getByRole('button', { name: 'Carrito, 2 prendas' }),
  ).toBeInTheDocument()
  expect(row.getByText('2 prendas')).toBeVisible()
  expect(row.getByText('$25.000 c/u')).toBeVisible()
  expect(row.getByText('Subtotal $50.000')).toBeVisible()
  fireEvent.click(row.getByRole('link', { name: 'Ver carrito' }))
  expect(window.location.pathname).toBe('/cart')
  expect(
    screen.getByLabelText(/Unidades de Remera Essential/),
  ).toHaveTextContent('2')
  app.unmount()
  open()
  expect(await screen.findByText('Blanco · Talle M')).toBeVisible()
  click(/Reducir cantidad de Remera Essential/)
  expect(
    screen.getByRole('button', { name: 'Carrito, 1 prenda' }),
  ).toBeInTheDocument()
  click(/Quitar Remera Essential/)
  expect(screen.getByText('Tu carrito está vacío.')).toBeVisible()
})

test('corrige líneas restauradas excedidas, quita referencias obsoletas y permite vaciar', async () => {
  writeCart([
    { ...white, quantity: 5 },
    { ...white, variantId: 'eliminada' },
  ])
  open()
  expect(await screen.findByText(/solo hay 3 unidades/)).toBeVisible()
  click(/Reducir cantidad de Remera Essential, Blanco/)
  expect(
    screen.getByLabelText(/Unidades de Remera Essential, Blanco/),
  ).toHaveTextContent('3')
  expect(
    screen.getByText('Esta variante ya no está en el catálogo.'),
  ).toBeVisible()
  click(/Quitar Remera Essential, Variante sin referencia/)
  expect(screen.getByText(/Pack aplicado/)).toBeVisible()
  click('Vaciar carrito')
  expect(screen.getByText('Tu carrito está vacío.')).toBeVisible()
})

test('rechaza un pack válido en el configurador si las líneas existentes agotan una variante', async () => {
  writeCart([{ ...white, quantity: 3 }])
  open('/pack')
  await screen.findByRole('heading', { name: 'Armá tu pack x3' })
  for (const [index, size] of ['M', 'L', 'XL'].entries()) {
    const card = screen.getByRole('article', { name: `Remera 0${index + 1}` })
    fireEvent.click(within(card).getByRole('button', { name: size }))
  }
  click('Agregar pack al carrito')
  expect(screen.getByRole('alert')).toHaveTextContent('solo hay 3 unidades')
  expect(screen.getByText('Tu pack está listo')).toBeVisible()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  click('Carrito, 3 prendas')
  expect(
    within(screen.getByRole('dialog')).getAllByRole('listitem'),
  ).toHaveLength(1)
})

test('avisa errores de CP, simula envío y conserva retiro al navegar al checkout', async () => {
  writeCart([white])
  open()
  await screen.findByText('Blanco · Talle M')
  const summary = within(
    screen.getByRole('complementary', { name: 'Resumen de compra' }),
  )
  expect(summary.getByText('Total parcial')).toBeVisible()
  expect(summary.getByText('A calcular')).toBeVisible()
  expect(screen.getByRole('button', { name: /Iniciar compra/ })).toBeDisabled()
  click('Calcular')
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Ingresá 4 números o un CPA',
  )
  fireEvent.change(screen.getByLabelText('Código postal'), {
    target: { value: 'x5186aaa' },
  })
  click('Calcular')
  expect(screen.getByText(/Estimación simulada: \$6\.500/)).toBeVisible()
  expect(screen.getByText('$31.500')).toBeVisible()
  expect(summary.getByText('Total', { exact: true })).toBeVisible()
  expect(summary.queryByText('Total parcial')).not.toBeInTheDocument()
  click('Aplicar')
  expect(screen.getByText('No hay cupones disponibles.')).toBeVisible()
  fireEvent.click(screen.getByRole('radio', { name: 'Retiro presencial' }))
  expect(screen.getByText(/Prudencio Bustos 257/)).toBeVisible()
  expect(screen.getByText('Sin costo')).toBeVisible()
  expect(summary.getByText('Retiro', { exact: true })).toBeVisible()
  expect(summary.getAllByText('$25.000')).toHaveLength(2)
  fireEvent.click(screen.getByRole('link', { name: /Iniciar compra/ }))
  expect(window.location.pathname).toBe('/checkout')
  expect(
    await screen.findByRole('heading', { name: 'Datos de compra' }),
  ).toBeVisible()
  expect(screen.getByRole('radio', { name: /Retiro presencial/ })).toBeChecked()
  fireEvent.click(screen.getByRole('link', { name: /Volver al carrito/ }))
  expect(screen.getByRole('radio', { name: 'Retiro presencial' })).toBeChecked()
})
