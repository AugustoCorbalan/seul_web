import white from '../../../assets/products/essential-blanco.webp'
import gray from '../../../assets/products/essential-gris-melange.webp'
import blue from '../../../assets/products/essential-azul-marino.webp'
import black from '../../../assets/products/essential-negro.webp'
import type { CatalogColor, CatalogProduct, CatalogRepository } from './catalog'
import { essentialPriceMinor } from './collection'

const colors: readonly {
  color: CatalogColor
  sizes: readonly string[]
  code: string
}[] = [
  {
    color: {
      slug: 'blanco',
      name: 'Blanco',
      hex: '#f5f5f5',
      image: { src: white, width: 224, height: 195 },
    },
    sizes: ['S', 'M', 'L', 'XL'],
    code: 'BLA',
  },
  {
    color: {
      slug: 'gris-melange',
      name: 'Gris melange',
      hex: '#a9a9a9',
      image: { src: gray, width: 224, height: 195 },
    },
    sizes: ['S', 'M', 'L', 'XXL'],
    code: 'GRI',
  },
  {
    color: {
      slug: 'azul-marino',
      name: 'Azul marino',
      hex: '#17233b',
      image: { src: blue, width: 224, height: 195 },
    },
    sizes: ['M', 'L', 'XL', 'XXL'],
    code: 'AZM',
  },
  {
    color: {
      slug: 'negro',
      name: 'Negro',
      hex: '#171717',
      image: { src: black, width: 225, height: 195 },
    },
    sizes: ['S', 'M', 'L', 'XL', 'XXL'],
    code: 'NEG',
  },
]

const products: readonly CatalogProduct[] = [
  {
    id: 'fixture-essential',
    slug: 'remera-essential',
    name: 'Remera Essential',
    priceMinor: essentialPriceMinor,
    featured: true,
    variants: colors.flatMap(({ color, sizes, code }) =>
      sizes.map((size) => ({
        sku: `ESS-${code}-${size}`,
        color,
        size,
        active: true,
      })),
    ),
  },
]

export const fixtureCatalog: CatalogRepository = {
  async listPublished() {
    return products
  },
}
