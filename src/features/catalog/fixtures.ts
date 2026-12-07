import white from '../../../assets/products/essential-blanco.webp'
import gray from '../../../assets/products/essential-gris-melange.webp'
import blue from '../../../assets/products/essential-azul-marino.webp'
import black from '../../../assets/products/essential-negro.webp'
import detail from '../../../assets/products/detalle-dtf.webp'
import sizeGuide from '../../../assets/references/tabla-talles.webp'
import type { CatalogColor, CatalogProduct, CatalogRepository } from './catalog'
import { collection, essentialPack, essentialPriceMinor } from './collection'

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
    description: `Una prenda esencial, versátil y atemporal. Calce regular, ${collection.material} y producción 100% argentina.`,
    collectionLabel: collection.name,
    details: `${collection.material} · ${collection.finish} ${collection.origin}.`,
    pack: essentialPack,
    referencePhotos: [
      {
        src: detail,
        width: 560,
        height: 384,
        alt: 'Detalle real del estampado DTF (referencia de terminación)',
        label: 'Detalle del estampado',
        caption:
          'Detalle real de terminación. Fotografía de referencia compartida entre colores.',
      },
    ],
    sizeGuide: {
      image: { src: sizeGuide, width: 667, height: 1000 },
      alt: 'Tabla de talles original SEÚL. El dibujo indica cómo medir el ancho y el largo de la remera.',
      measurements: [
        { size: 'S', width: 53, length: 71 },
        { size: 'M', width: 55, length: 72 },
        { size: 'L', width: 57, length: 75 },
        { size: 'XL', width: 61, length: 82 },
        { size: 'XXL', width: 63, length: 83 },
      ],
    },
    priceMinor: essentialPriceMinor,
    featured: true,
    variants: colors.flatMap(({ color, sizes, code }) =>
      sizes.map((size) => ({
        id: `fixture-essential-${color.slug}-${size.toLowerCase()}`,
        sku: `ESS-${code}-${size}`,
        color,
        size,
        active: true,
        availableQuantity:
          code === 'BLA' && size === 'S' ? 2 : essentialPack.quantity,
      })),
    ),
  },
]

export const fixtureCatalog: CatalogRepository = {
  async listPublished() {
    return products
  },
}
