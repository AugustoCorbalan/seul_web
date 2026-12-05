export interface CatalogImage {
  src: string
  width: number
  height: number
}

export interface CatalogPhoto extends CatalogImage {
  alt: string
  label: string
  caption?: string
}

export interface CatalogSizeGuide {
  image: CatalogImage
  alt: string
  measurements: readonly { size: string; width: number; length: number }[]
}

export interface CatalogColor {
  slug: string
  name: string
  hex: string
  image: CatalogImage
  photos?: readonly CatalogPhoto[]
}

export interface CatalogVariant {
  id: string
  sku: string
  color: CatalogColor
  size: string
  active: boolean
  availableQuantity: number
}

export interface CatalogPack {
  id: string
  quantity: number
  priceMinor: number
  individualPriceMinor: number
}

export function variantStock(variant: CatalogVariant | undefined): number {
  return variant?.active &&
    Number.isSafeInteger(variant.availableQuantity) &&
    variant.availableQuantity > 0
    ? variant.availableQuantity
    : 0
}

export interface CatalogProduct {
  id: string
  slug: string
  name: string
  description: string
  collectionLabel?: string
  details?: string
  referencePhotos?: readonly CatalogPhoto[]
  sizeGuide?: CatalogSizeGuide
  pack?: CatalogPack
  priceMinor: number
  featured: boolean
  variants: readonly CatalogVariant[]
}

export interface CatalogEntry {
  product: CatalogProduct
  color: CatalogColor
  sizes: readonly string[]
}

export interface CatalogRepository {
  listPublished(): Promise<readonly CatalogProduct[]>
}

export function productSizes(product: CatalogProduct) {
  return [...new Set(product.variants.map(({ size }) => size))]
}

export function findActiveVariant(
  product: CatalogProduct,
  colorSlug: string,
  size?: string,
) {
  return product.variants.find(
    (variant) =>
      variant.active &&
      variant.color.slug === colorSlug &&
      variant.size === size,
  )
}

export function toCatalogEntries(
  products: readonly CatalogProduct[],
): CatalogEntry[] {
  return products.flatMap((product) => {
    const byColor = new Map<
      string,
      { color: CatalogColor; sizes: Set<string> }
    >()
    for (const { active, color, size } of product.variants) {
      if (!active) continue
      const group = byColor.get(color.slug) ?? {
        color,
        sizes: new Set<string>(),
      }
      group.sizes.add(size)
      byColor.set(color.slug, group)
    }
    return Array.from(byColor.values(), ({ color, sizes }) => ({
      product,
      color,
      sizes: [...sizes],
    }))
  })
}

export function productHref({ product, color }: CatalogEntry) {
  return `/product/${encodeURIComponent(product.slug)}?color=${encodeURIComponent(color.slug)}`
}

export const sortOptions = [
  { value: 'default', label: 'Destacados' },
  { value: 'az', label: 'Color A–Z' },
  { value: 'za', label: 'Color Z–A' },
] as const

const compareColor = new Intl.Collator('es-AR')
const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('es-AR')

export function selectEntries(
  entries: readonly CatalogEntry[],
  params: URLSearchParams,
) {
  const colors = params.getAll('color')
  const sizes = params.getAll('talle')
  const terms = normalize(params.get('q') ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  const sort = params.get('orden')
  const filtered = entries.filter(({ product, color, sizes: entrySizes }) => {
    const searchable = normalize(`${product.name} ${color.name}`)
    return (
      (!colors.length || colors.includes(color.slug)) &&
      (!sizes.length || sizes.some((size) => entrySizes.includes(size))) &&
      terms.every((term) => searchable.includes(term))
    )
  })

  if (sort === 'az' || sort === 'za') {
    return filtered.sort(
      (a, b) =>
        compareColor.compare(a.color.name, b.color.name) *
        (sort === 'az' ? 1 : -1),
    )
  }

  return filtered.sort(
    (a, b) => Number(b.product.featured) - Number(a.product.featured),
  )
}
