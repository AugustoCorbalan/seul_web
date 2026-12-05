import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { App } from '../../app/App'
import { toCatalogEntries } from '../catalog/catalog'
import { essentialPack } from '../catalog/collection'
import { fixtureCatalog } from '../catalog/fixtures'
import { PackConfigurator } from './PackPage'
import { evaluatePack } from './packSelection'

beforeEach(() => window.localStorage.clear())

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

async function open() {
  window.history.replaceState(null, '', '/pack')
  render(<App />)
  return screen.findByRole('heading', { name: 'Armá tu pack x3' })
}

const card = (index: number) =>
  within(screen.getByRole('article', { name: `Remera 0${index}` }))
const add = () =>
  screen.getByRole('button', { name: 'Agregar pack al carrito' })
const choose = (index: number, option: string) =>
  fireEvent.click(card(index).getByRole('button', { name: option }))

test('renderiza tres tarjetas, progreso inicial y resumen comercial', async () => {
  expect(await open()).toBeVisible()
  expect(screen.getAllByRole('article')).toHaveLength(3)
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  expect(screen.getByText('0 de 3 remeras configuradas')).toBeVisible()
  expect(screen.getByText('$75.000')).toBeVisible()
  expect(screen.getByText('−$15.000')).toBeVisible()
  expect(screen.getByText('$60.000')).toBeVisible()
  expect(screen.getByText(/\$20\.000 por remera/)).toBeVisible()
  expect(add()).toBeDisabled()
})

test('cada prenda cambia su foto y conserva el talle solo cuando sigue siendo válido', async () => {
  await open()
  choose(1, 'M')
  choose(1, 'Azul marino')
  expect(
    card(1).getByRole('img', { name: 'Remera Essential Azul marino' }),
  ).toBeVisible()
  expect(card(1).getByRole('button', { name: 'M' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(card(2).getByRole('button', { name: 'M' })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  expect(
    card(1).getByRole('button', { name: 'S, no disponible' }),
  ).toBeDisabled()
  choose(1, 'XXL')
  choose(1, 'Blanco')
  expect(
    card(1).getByRole('button', { name: 'XXL, no disponible' }),
  ).toBeDisabled()
  expect(card(1).getByText('Talle: Elegí tu talle')).toBeVisible()
  expect(
    card(2).getByRole('img', { name: 'Remera Essential Azul marino' }),
  ).toBeVisible()
})

test('bloquea acumulación superior al stock simulado y admite repetir dentro del límite', async () => {
  await open()
  for (const index of [1, 2, 3]) {
    choose(index, 'Blanco')
    choose(index, 'S')
  }
  expect(screen.getByRole('alert')).toHaveTextContent(
    'supera las unidades disponibles de muestra',
  )
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2')
  expect(add()).toBeDisabled()
  choose(3, 'M')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '3')
  expect(add()).toBeEnabled()
  fireEvent.click(add())
  const cart = await screen.findByRole('dialog', { name: 'Tu carrito' })
  expect(within(cart).getByText('3 prendas')).toBeVisible()
  expect(within(cart).getByText(/Pack aplicado/)).toBeVisible()
})

test('entrega las tres selecciones con identificadores reales y cantidad uno', async () => {
  const products = await fixtureCatalog.listPublished()
  const onPurchase = vi.fn()
  render(
    <MemoryRouter>
      <PackConfigurator
        entries={toCatalogEntries(products)}
        onPurchase={onPurchase}
      />
    </MemoryRouter>,
  )
  fireEvent.submit(add().closest('form')!)
  expect(onPurchase).not.toHaveBeenCalled()
  choose(1, 'M')
  choose(2, 'L')
  choose(3, 'XL')
  expect(screen.getByText('Tu pack está listo')).toBeVisible()
  fireEvent.click(add())
  expect(onPurchase).toHaveBeenCalledExactlyOnceWith([
    {
      productId: products[0].id,
      variantId: 'fixture-essential-blanco-m',
      quantity: 1,
    },
    {
      productId: products[0].id,
      variantId: 'fixture-essential-azul-marino-l',
      quantity: 1,
    },
    {
      productId: products[0].id,
      variantId: 'fixture-essential-negro-xl',
      quantity: 1,
    },
  ])
})

test('rechaza combinaciones inexistentes y configuraciones de longitud incorrecta', async () => {
  const products = await fixtureCatalog.listPublished()
  const variant = {
    productId: products[0].id,
    colorSlug: 'azul-marino',
    size: 'M',
  }
  const invalid = evaluatePack(
    [variant, { ...variant, size: 'S' }, { ...variant, productId: 'otro' }],
    products,
    essentialPack.quantity,
  )
  expect(invalid.states).toEqual(['ready', 'unavailable', 'unavailable'])
  expect(invalid.selections).toBeUndefined()
  expect(
    evaluatePack([variant, variant], products, essentialPack.quantity)
      .selections,
  ).toBeUndefined()
  expect(
    evaluatePack(
      [variant, variant, variant, variant],
      products,
      essentialPack.quantity,
    ).selections,
  ).toBeUndefined()
})

test('abre la guía original y restaura el foco al cerrarla', async () => {
  await open()
  const trigger = screen.getByRole('button', {
    name: /Consultar guía de talles/,
  })
  fireEvent.click(trigger)
  const dialog = screen.getByRole('dialog', { name: 'Guía de talles' })
  const close = within(dialog).getByRole('button', { name: 'Cerrar' })
  expect(close).toHaveFocus()
  expect(
    within(dialog).getByRole('img', { name: /Tabla de talles original SEÚL/ }),
  ).toBeVisible()
  fireEvent.click(close)
  expect(dialog).not.toHaveAttribute('open')
  expect(trigger).toHaveFocus()
})
