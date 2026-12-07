const ars = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 0,
})

export const formatArs = (amountMinor: number) =>
  ars.format(amountMinor / 100).replace(/\s/g, '')

export const collection = {
  name: 'Colección Essentials',
  tagline: 'Esenciales, versátiles y atemporales.',
  material: '100% algodón',
  origin: '100% argentino',
  finish:
    'Calce regular fit, estampado DTF en el pecho y etiqueta cosida en la manga.',
}

export const essentialPriceMinor = 2_500_000
export const essentialPack = {
  id: 'essential-x3',
  quantity: 3,
  priceMinor: 6_000_000,
  individualPriceMinor: essentialPriceMinor,
  initialColorSlugs: ['blanco', 'azul-marino', 'negro'],
}
