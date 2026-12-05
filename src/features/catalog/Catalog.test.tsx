import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { App } from '../../app/App'
import { fixtureCatalog } from './fixtures'

// jsdom lacks the native dialog methods. Chrome checks modality and Enter.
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

function open(pathname: string) {
  window.history.replaceState(null, '', pathname)
  return render(<App />)
}

function cards() {
  return within(screen.getByRole('main')).getAllByRole('link', {
    name: /Remera Essential ·/,
  })
}

async function openCatalog() {
  open('/shop')
  await screen.findByText('4 colores')
}

test('la Home contiene la colección destacada, los importes y la información del producto', async () => {
  open('/')
  expect(
    screen.getByRole('heading', { level: 1, name: /no es solo vestir bien/i }),
  ).toBeVisible()
  expect(
    screen.getByRole('img', { name: 'Composición editorial de remeras SEÚL' }),
  ).toBeVisible()
  await screen.findByRole('link', { name: /Remera Essential · Blanco/ })
  expect(cards()).toHaveLength(4)
  expect(screen.getByText('$60.000')).toBeVisible()
  expect(
    screen.getByText(/ahorrás \$15\.000 \(\$20\.000 c\/u\)/i),
  ).toBeVisible()
  expect(
    screen.queryByText(
      /estampado DTF en el pecho y etiqueta cosida en la manga/,
    ),
  ).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Armar pack x3' })).toHaveAttribute(
    'href',
    '/pack',
  )
})

test('un solo producto se proyecta como cuatro tarjetas con el mismo slug', async () => {
  await openCatalog()
  const products = await fixtureCatalog.listPublished()
  expect(products).toHaveLength(1)
  expect(
    new Set(products.flatMap((p) => p.variants.map((v) => v.color.slug))).size,
  ).toBe(4)
  expect(cards()).toHaveLength(4)
  expect(cards().map((card) => card.getAttribute('href'))).toEqual([
    '/product/remera-essential?color=blanco',
    '/product/remera-essential?color=gris-melange',
    '/product/remera-essential?color=azul-marino',
    '/product/remera-essential?color=negro',
  ])
})

test('combina filtros de color y talle y permite limpiar un resultado vacío', async () => {
  await openCatalog()
  fireEvent.click(screen.getByRole('button', { name: 'Filtros' }))
  fireEvent.click(screen.getByRole('button', { name: 'XXL' }))
  expect(screen.getByText('3 colores')).toBeVisible()
  expect(
    cards().every((card) => !card.getAttribute('href')?.includes('blanco')),
  ).toBe(true)
  fireEvent.click(screen.getByRole('checkbox', { name: 'Blanco' }))
  expect(screen.getByText('0 colores')).toBeVisible()
  expect(
    screen.getByRole('heading', { name: 'No encontramos remeras' }),
  ).toBeVisible()
  fireEvent.click(
    screen.getByRole('button', { name: 'Ver colección completa' }),
  )
  expect(cards()).toHaveLength(4)
  expect(screen.getByRole('checkbox', { name: 'Blanco' })).not.toBeChecked()
  expect(screen.getByRole('button', { name: 'XXL' })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
})

function openSearch() {
  const trigger = screen.getByRole('button', { name: 'Buscar en la tienda' })
  fireEvent.click(trigger)
  const dialog = screen.getByRole('dialog', { name: 'Buscar' })
  const field = within(dialog).getByRole('searchbox', {
    name: 'Buscar por nombre o color',
  })
  return { trigger, dialog, field }
}

test('el modal enfoca el campo, contiene Tab y devuelve el foco al cerrar', () => {
  open('/about')
  const { trigger, dialog, field } = openSearch()
  expect(field).toHaveFocus()
  const close = within(dialog).getByRole('button', { name: 'Cerrar búsqueda' })
  const clear = within(dialog).getByRole('button', { name: 'Limpiar búsqueda' })
  close.focus()
  fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })
  expect(clear).toHaveFocus()
  fireEvent.keyDown(clear, { key: 'Tab' })
  expect(close).toHaveFocus()
  fireEvent.click(close)
  expect(dialog).not.toHaveAttribute('open')
  expect(trigger).toHaveFocus()
  fireEvent.click(trigger)
  fireEvent(dialog, new Event('cancel', { cancelable: true }))
  expect(dialog).not.toHaveAttribute('open')
  expect(trigger).toHaveFocus()
  expect(window.location.pathname).toBe('/about')
})

test.each([
  ['Remera Essential', '4 colores'],
  ['ÁZUL essential', '1 color'],
  ['Buzo', '0 colores'],
])('envía «%s» desde el modal al catálogo', async (term, count) => {
  open('/')
  const { dialog, field } = openSearch()
  fireEvent.change(field, { target: { value: term } })
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Ver resultados' }),
  )
  expect(await screen.findByText(count)).toBeVisible()
  expect(window.location.pathname).toBe('/shop')
  expect(new URLSearchParams(window.location.search).get('q')).toBe(term)
  expect(screen.getByText(`Búsqueda: «${term}»`)).toBeVisible()
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  if (count === '1 color')
    expect(cards()[0]).toHaveAccessibleName(/Azul marino/)
  if (count === '0 colores') {
    expect(
      screen.getByRole('heading', { name: 'No encontramos remeras' }),
    ).toBeVisible()
  }
})

test('lee la búsqueda de la URL y al limpiarla conserva filtros y orden', async () => {
  open('/shop?q=Negro&color=azul-marino&talle=M&orden=za')
  expect(await screen.findByText('0 colores')).toBeVisible()
  const { field, dialog } = openSearch()
  expect(field).toHaveValue('Negro')
  fireEvent.change(field, { target: { value: 'Essential' } })
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Ver resultados' }),
  )
  expect(screen.getByText('1 color')).toBeVisible()
  expect(dialog).not.toHaveAttribute('open')
  fireEvent.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }))
  expect(cards()[0]).toHaveAccessibleName(/Azul marino/)
  expect(
    Object.fromEntries(new URLSearchParams(window.location.search)),
  ).toEqual({
    color: 'azul-marino',
    talle: 'M',
    orden: 'za',
  })
})

test('ordena los colores en ambas direcciones y restaura destacados', async () => {
  await openCatalog()
  const sort = screen.getByRole('combobox', { name: 'Ordenar por' })
  const colors = () =>
    cards().map((card) =>
      new URL(
        card.getAttribute('href') ?? '',
        window.location.href,
      ).searchParams.get('color'),
    )
  fireEvent.change(sort, { target: { value: 'az' } })
  expect(colors()).toEqual(['azul-marino', 'blanco', 'gris-melange', 'negro'])
  fireEvent.change(sort, { target: { value: 'za' } })
  expect(colors()).toEqual(['negro', 'gris-melange', 'blanco', 'azul-marino'])
  fireEvent.change(sort, { target: { value: 'default' } })
  expect(colors()).toEqual(['blanco', 'gris-melange', 'azul-marino', 'negro'])
})

test('navega de Home a colección, ficha y configurador del pack', async () => {
  open('/')
  fireEvent.click(screen.getByRole('link', { name: 'Ver colección' }))
  await screen.findByText('4 colores')
  fireEvent.click(cards()[0])
  expect(
    await screen.findByRole('heading', { name: 'Remera Essential' }),
  ).toBeVisible()
  expect(window.location.search).toBe('?color=blanco')
  fireEvent.click(
    within(screen.getByRole('navigation', { name: 'Migas de pan' })).getByRole(
      'link',
      { name: 'Tienda' },
    ),
  )
  fireEvent.click(screen.getByRole('link', { name: 'Armar pack x3' }))
  expect(
    await screen.findByRole('heading', { name: 'Armá tu pack x3' }),
  ).toBeVisible()
})
