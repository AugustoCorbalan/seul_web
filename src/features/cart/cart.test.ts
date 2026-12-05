import { beforeEach, expect, test } from 'vitest'
import { fixtureCatalog } from '../catalog/fixtures'
import { addLines, resolveLine } from './cart'
import { cartStorageKey, readCart, writeCart } from './cartStorage'
import { cartReducer, initialCart } from './cartState'
import { calculateCart } from './cartTotals'

const catalog = await fixtureCatalog.listPublished()
const [product] = catalog
const [white, blue, black] = ['blanco-m', 'azul-marino-l', 'negro-xl'].map(
  (suffix) => ({
    productId: product.id,
    variantId: `${product.id}-${suffix}`,
    quantity: 1,
  }),
)
const calculate = (lines: (typeof white)[]) =>
  calculateCart(lines.map((line) => resolveLine(line, catalog)))

beforeEach(() => window.localStorage.clear())

test.each(
  [0, 25000, 50000, 60000, 85000, 110000, 120000, 145000, 170000, 180000].map(
    (total, units) => [units, total],
  ),
)('%i prendas en tres variantes totalizan $%i', (units, total) => {
  const lines = [white, blue, black]
    .map((line, index) => ({
      ...line,
      quantity: Math.min(3, units - index * 3),
    }))
    .filter(({ quantity }) => quantity > 0)
  expect(calculate(lines)).toMatchObject({
    units,
    subtotal: units * 2_500_000,
    total: total * 100,
    discount: Math.floor(units / 3) * 1_500_000,
  })
})

test('acumula variantes iguales y llega al mismo resultado con altas individuales o en lote', () => {
  const selections = [white, blue, white]
  const batch = addLines([], selections, catalog)
  expect(batch).toEqual({ ok: true, lines: [{ ...white, quantity: 2 }, blue] })
  let state = initialCart({ lines: [] })
  for (const line of selections)
    state = cartReducer(state, {
      type: 'add',
      selections: [line],
      catalog,
      source: 'product',
    })
  if (!batch.ok) throw new Error(batch.message)
  expect(calculate(batch.lines)).toEqual(calculate(state.lines))
  expect(state.drawerOpen).toBe(true)
})

test.each([
  { ...white, quantity: 2 },
  { ...white, quantity: 0 },
  { ...white, quantity: 1.25 },
  { ...white, productId: 'inexistente' },
  { ...white, variantId: 'inexistente' },
])('rechaza la operación completa y conserva el carrito ante %j', (invalid) => {
  const lines = [{ ...white, quantity: 2 }]
  const state = cartReducer(initialCart({ lines }), {
    type: 'add',
    source: 'pack',
    catalog,
    selections: [blue, invalid, black],
  })
  expect(state.lines).toBe(lines)
  expect(state.drawerOpen).toBe(false)
  expect(state.feedback?.source).toBe('pack')
})

test('recalcula el descuento tras cambiar, quitar y vaciar', () => {
  const start = initialCart({ lines: [white, blue] })
  const grown = cartReducer(start, {
    type: 'change',
    key: white,
    quantity: 2,
    catalog,
  })
  expect(calculate(grown.lines).discount).toBe(1_500_000)
  const rejected = cartReducer(grown, {
    type: 'change',
    key: white,
    quantity: 4,
    catalog,
  })
  expect(rejected.lines).toBe(grown.lines)
  const removed = cartReducer(grown, { type: 'remove', key: blue })
  expect(calculate(removed.lines).discount).toBe(0)
  expect(cartReducer(removed, { type: 'empty' }).lines).toEqual([])
})

test('excluye las prendas que no son elegibles y resuelve precios vigentes', () => {
  const other = {
    ...product,
    id: 'otro',
    priceMinor: 2_600_000,
    pack: undefined,
  }
  const lines = [white, blue, { ...black, productId: other.id }].map((line) =>
    resolveLine(line, [product, other]),
  )
  expect(calculateCart(lines)).toMatchObject({
    discount: 0,
    subtotal: 7_600_000,
  })
})

test('persiste solo referencias con versión y detecta referencias obsoletas al resolver', () => {
  const outdated = [
    { ...white, quantity: 5 },
    { ...black, variantId: 'borrada' },
  ]
  expect(writeCart(outdated)).toBe(true)
  const saved = window.localStorage.getItem(cartStorageKey)
  expect(JSON.parse(saved!)).toEqual({ version: 1, lines: outdated })
  expect(readCart().lines).toEqual(outdated)
  expect(outdated.map((line) => resolveLine(line, catalog).issue)).toEqual([
    expect.stringContaining('solo hay 3'),
    expect.stringContaining('ya no está'),
  ])
})

test.each([
  '{mal',
  '{"version":2,"lines":[]}',
  '{"version":1,"lines":[{"quantity":0}]}',
])('descarta datos corruptos o incompatibles: %s', (raw) => {
  window.localStorage.setItem(cartStorageKey, raw)
  expect(readCart()).toMatchObject({
    lines: [],
    storageNotice: expect.any(String),
  })
})

test('mantiene el carrito operativo en memoria cuando el almacenamiento está bloqueado', () => {
  const blocked = () => {
    throw new DOMException('blocked', 'SecurityError')
  }
  const state = cartReducer(initialCart(readCart(blocked)), {
    type: 'add',
    selections: [white],
    source: 'product',
    catalog,
  })
  expect(state.lines).toEqual([white])
  expect(state.storageNotice).toMatch(/durante esta visita/)
  expect(writeCart(state.lines, blocked)).toBe(false)
})
