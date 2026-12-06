import { expect, test } from 'vitest'
import { resolveLine } from '../cart/cart'
import { estimateDelivery } from '../cart/cartDelivery'
import { fixtureCatalog } from '../catalog/fixtures'
import { prepareCheckout } from './checkoutRequest'
import { checkoutSchema } from './checkoutSchema'

const contact = {
  firstName: 'Ana',
  lastName: 'Pérez',
  email: 'ana@example.com',
  phone: '+54 (351) 555-0123',
}
const address = {
  province: 'Córdoba',
  city: 'Alta Gracia',
  postalCode: ' x5186aaa ',
  street: 'Belgrano',
  number: '100',
  apartment: '',
}
const catalog = await fixtureCatalog.listPublished()
const product = catalog[0]
const selection = {
  productId: product.id,
  variantId: product.variants[0].id,
  quantity: 1,
}
const lines = [resolveLine(selection, catalog)]

test('valida contacto y distingue domicilio requerido de retiro', () => {
  expect(
    checkoutSchema.safeParse({ ...contact, method: 'shipping' }).success,
  ).toBe(false)
  expect(
    checkoutSchema.safeParse({
      ...contact,
      method: 'pickup',
      email: 'invalido',
      phone: '123foo',
    }).success,
  ).toBe(false)
  const pickup = checkoutSchema.parse({
    ...contact,
    ...address,
    method: 'pickup',
  })
  expect(pickup).toEqual({ ...contact, method: 'pickup' })
  expect(
    prepareCheckout(
      pickup,
      lines,
      { method: 'pickup', postalCode: '' },
      'test',
    ),
  ).toEqual({
    items: [selection],
    contact,
    delivery: { method: 'pickup' },
    idempotencyKey: 'test',
  })
})

test('prepara referencias, domicilio y cotización simulada sin importes de cliente', () => {
  const values = checkoutSchema.parse({
    ...contact,
    ...address,
    method: 'shipping',
  })
  const delivery = {
    method: 'shipping' as const,
    postalCode: 'X5186AAA',
    quote: estimateDelivery('X5186AAA'),
  }
  expect(prepareCheckout(values, lines, delivery, 'test')).toEqual({
    items: [selection],
    contact,
    delivery: {
      method: 'shipping',
      address: {
        province: 'Córdoba',
        city: 'Alta Gracia',
        street: 'Belgrano',
        number: '100',
        postalCode: 'X5186AAA',
      },
    },
    shippingQuoteId: 'demo-X5186AAA',
    idempotencyKey: 'test',
  })
  expect(
    prepareCheckout(
      values,
      lines,
      { ...delivery, quote: estimateDelivery('5000') },
      'test',
    ),
  ).toBeUndefined()
  expect(prepareCheckout(values, [], delivery, 'test')).toBeUndefined()
  expect(
    prepareCheckout(
      values,
      [resolveLine({ ...selection, quantity: 999 }, catalog)],
      delivery,
      'test',
    ),
  ).toBeUndefined()
})
