import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

test.beforeEach(async ({ context, baseURL }) => {
  await context.route('**/*', (route) =>
    new URL(route.request().url()).origin === baseURL
      ? route.continue()
      : route.abort(),
  )
})

const drawer = (page: Page) => page.getByRole('dialog', { name: 'Tu carrito' })
const main = (page: Page) => page.getByRole('main')
const summary = (page: Page) =>
  page.getByRole('complementary', { name: 'Resumen del pedido' })
const pay = (page: Page) =>
  page.getByRole('button', { name: 'Continuar a Mercado Pago' })

const amountFor = (scope: Locator, label: string) =>
  scope.getByText(label, { exact: true }).locator('..').getByRole('definition')

async function openCart(page: Page) {
  await drawer(page).getByRole('link', { name: 'Ver carrito' }).click()
  await expect(page).toHaveURL(/\/cart$/)
}

async function chooseProduct(page: Page) {
  await page.goto('/')
  await page.getByRole('link', { name: 'Ver colección' }).click()
  await main(page)
    .getByRole('link', { name: /Remera Essential · Blanco/ })
    .click()
  await page.getByRole('button', { name: 'Negro', exact: true }).click()
  await page.getByRole('button', { name: 'M', exact: true }).click()
}

async function addProduct(page: Page) {
  await page.getByRole('button', { name: 'Agregar al carrito' }).click()
  await expect(drawer(page)).toBeVisible()
}

async function addPack(page: Page) {
  await page.goto('/')
  await main(page).getByRole('link', { name: 'Armar pack x3' }).click()
  for (const [index, size] of ['M', 'L', 'XL'].entries()) {
    await page
      .getByRole('article', { name: `Remera 0${index + 1}` })
      .getByRole('button', { name: size, exact: true })
      .click()
  }
  await page.getByRole('button', { name: 'Agregar pack al carrito' }).click()
  await openCart(page)
}

async function fillContact(page: Page) {
  await page.getByLabel('Correo electrónico').fill('cliente@example.com')
  await page.getByLabel('Nombre', { exact: true }).fill('Nombre de prueba')
  await page.getByLabel('Apellido').fill('Apellido de prueba')
  await page.getByLabel('Teléfono').fill('+54 351 555 0100')
}

async function fillAddress(page: Page) {
  await page.getByLabel('Provincia').selectOption('Córdoba')
  await page.getByLabel('Localidad').fill('Alta Gracia')
  await page.getByLabel('Calle', { exact: true }).fill('Calle de prueba')
  await page.getByLabel('Número', { exact: true }).fill('100')
}

async function checkoutWithPickup(page: Page) {
  await page.getByRole('radio', { name: /Retiro presencial/ }).check()
  await page.getByRole('link', { name: 'Iniciar compra' }).click()
  await expect(
    page.getByRole('heading', { name: 'Datos de compra' }),
  ).toBeVisible()
}

async function simulate(page: Page) {
  await pay(page).click()
  await expect(
    page.getByText(/Simulación completada\. No se realizó un pago/),
  ).toBeVisible()
}

test('compra individual desde la Home hasta la simulación', async ({
  page,
}) => {
  await chooseProduct(page)
  await addProduct(page)
  await expect(drawer(page).getByText('Negro · Talle M')).toBeVisible()
  await openCart(page)
  await checkoutWithPickup(page)
  await expect(amountFor(summary(page), 'Total')).toHaveText('$25.000')
  await fillContact(page)
  await simulate(page)
  await expect(
    page.getByRole('button', { name: 'Carrito, 1 prenda' }),
  ).toBeVisible()
})

test('compra un pack con envío a domicilio por $66.500', async ({ page }) => {
  await addPack(page)
  await page.getByLabel('Código postal').fill('5186')
  await page.getByRole('button', { name: 'Calcular', exact: true }).click()
  await page.getByRole('link', { name: 'Iniciar compra' }).click()
  await expect(page.getByLabel('Código postal')).toHaveValue('5186')
  await expect(
    page.getByText('Estimación simulada: $6.500.', { exact: true }),
  ).toBeVisible()
  await fillAddress(page)
  await fillContact(page)
  await expect(amountFor(summary(page), 'Total')).toHaveText('$66.500')
  await simulate(page)
})

test('retira un pack en Gimnasio Titán por $60.000', async ({ page }) => {
  await addPack(page)
  await checkoutWithPickup(page)
  await expect(
    page.getByText('Prudencio Bustos 257, X5186 Alta Gracia, Córdoba', {
      exact: false,
    }),
  ).toBeVisible()
  await expect(page.getByLabel('Calle', { exact: true })).toHaveCount(0)
  await expect(amountFor(summary(page), 'Retiro')).toHaveText('Sin costo')
  await expect(amountFor(summary(page), 'Total')).toHaveText('$60.000')
})

test('aplica automáticamente el descuento al agregar tres prendas por separado', async ({
  page,
}) => {
  await chooseProduct(page)
  for (let i = 0; i < 3; i++) {
    await addProduct(page)
    if (i < 2)
      await drawer(page).getByRole('button', { name: 'Cerrar carrito' }).click()
  }
  await openCart(page)
  const amounts = page.getByRole('complementary', { name: 'Resumen de compra' })
  await expect(amountFor(amounts, 'Descuento pack x3')).toHaveText('−$15.000')
  await expect(amountFor(amounts, 'Total parcial')).toHaveText('$60.000')
})

test('restaura variantes y cantidades al recargar', async ({ page }) => {
  await addPack(page)
  await page.getByRole('button', { name: /Aumentar cantidad.*Blanco/ }).click()
  await expect(main(page).getByLabel(/Unidades de .*Blanco/)).toHaveText('2')
  await page.reload()
  await expect(
    page.getByRole('button', { name: 'Carrito, 4 prendas' }),
  ).toBeVisible()
  await expect(main(page).getByLabel(/Unidades de .*Blanco/)).toHaveText('2')
  await expect(main(page).getByText(/Azul marino · Talle L/)).toBeVisible()
  await checkoutWithPickup(page)
  await expect(amountFor(summary(page), 'Total')).toHaveText('$85.000')
})

test('bloquea carrito vacío, contacto inválido y cotización pendiente', async ({
  page,
}) => {
  await page.goto('/checkout')
  await expect(page.getByText('Tu carrito está vacío.')).toBeVisible()
  await expect(pay(page)).toHaveCount(0)
  await chooseProduct(page)
  await addProduct(page)
  await openCart(page)
  await expect(
    page.getByRole('button', { name: 'Iniciar compra' }),
  ).toBeDisabled()
  await page.goto('/checkout')
  await page.getByLabel('Correo electrónico').fill('correo-invalido')
  await pay(page).click()
  await expect(
    page.getByText('Ingresá un correo electrónico válido.'),
  ).toBeVisible()
  await expect(page.getByLabel('Correo electrónico')).toBeFocused()
  await fillContact(page)
  await fillAddress(page)
  await page.getByLabel('Código postal').fill('5186')
  await pay(page).click()
  await expect(page.getByText('Calculá el envío para continuar.')).toBeVisible()
  await expect(page.getByText(/Simulación completada/)).toHaveCount(0)
  await expect(
    summary(page).getByText('Total parcial', { exact: true }),
  ).toBeVisible()
})

test('busca por color desde el navbar y muestra los resultados del catálogo', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Buscar en la tienda' }).click()
  const searchDialog = page.getByRole('dialog', { name: 'Buscar' })
  const query = searchDialog.getByLabel('Buscar por nombre o color')
  await expect(query).toBeFocused()
  await query.fill('azul marino')
  await query.press('Enter')
  await expect(page).toHaveURL(/\/shop\?q=azul\+marino$/)
  await expect(searchDialog).toBeHidden()
  await expect(
    main(page).getByRole('link', { name: /Remera Essential · Azul marino/ }),
  ).toBeVisible()
  await expect(
    main(page).getByRole('link', { name: /Remera Essential · Blanco/ }),
  ).toHaveCount(0)
})
