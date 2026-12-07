import type { FieldErrors, Resolver } from 'react-hook-form'
import { z } from 'zod'
import { estimateDelivery } from '../cart/cartDelivery'

export const provinces = [
  'Buenos Aires',
  'Ciudad Autónoma de Buenos Aires',
  'Catamarca',
  'Chaco',
  'Chubut',
  'Córdoba',
  'Corrientes',
  'Entre Ríos',
  'Formosa',
  'Jujuy',
  'La Pampa',
  'La Rioja',
  'Mendoza',
  'Misiones',
  'Neuquén',
  'Río Negro',
  'Salta',
  'San Juan',
  'San Luis',
  'Santa Cruz',
  'Santa Fe',
  'Santiago del Estero',
  'Tierra del Fuego',
  'Tucumán',
] as const

const required = (message: string) => z.string().trim().min(1, message)
const optional = z.string().trim().optional()
const contact = {
  firstName: required('Ingresá tu nombre.'),
  lastName: required('Ingresá tu apellido.'),
  email: z
    .string()
    .trim()
    .pipe(z.email('Ingresá un correo electrónico válido.')),
  phone: required('Ingresá tu teléfono.').refine((value) => {
    const length = value.replace(/\D/g, '').length
    return /^\+?[\d ().-]+$/.test(value) && length >= 8 && length <= 15
  }, 'Ingresá un teléfono válido, con código de área.'),
}

export const destination = z.object({
  province: required('Seleccioná una provincia.').refine(
    (value) => provinces.some((province) => province === value),
    'Seleccioná una provincia válida.',
  ),
  city: required('Ingresá la localidad.'),
  postalCode: z
    .string()
    .refine(
      (value) => !!estimateDelivery(value),
      'Ingresá 4 números o un CPA completo.',
    )
    .transform((value) => value.trim().toUpperCase()),
})

export const checkoutSchema = z.discriminatedUnion('method', [
  z.object({ ...contact, method: z.literal('pickup') }),
  destination.extend({
    ...contact,
    method: z.literal('shipping'),
    street: required('Ingresá la calle.'),
    number: required('Ingresá el número.'),
    apartment: optional,
    references: optional,
  }),
])

export type CheckoutValues = z.output<typeof checkoutSchema>
export interface CheckoutFields {
  method: CheckoutValues['method']
  firstName: string
  lastName: string
  email: string
  phone: string
  province?: string
  city?: string
  postalCode?: string
  street?: string
  number?: string
  apartment?: string
  references?: string
}

export const checkoutResolver: Resolver<
  CheckoutFields,
  unknown,
  CheckoutValues
> = (values) => {
  const result = checkoutSchema.safeParse(values)
  if (result.success) return { values: result.data, errors: {} }
  const errors: FieldErrors<CheckoutFields> = {}
  for (const issue of result.error.issues) {
    const key = issue.path[0] as keyof CheckoutFields
    errors[key] ??= { type: issue.code, message: issue.message }
  }
  return { values: {}, errors }
}
