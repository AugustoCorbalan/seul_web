import type { CatalogColor } from '../catalog/catalog'
import './VariantOptions.scss'

interface ColorOptionsProps {
  colors: readonly CatalogColor[]
  selected: string
  onSelect: (slug: string) => void
}

export function ColorOptions({
  colors,
  selected,
  onSelect,
}: ColorOptionsProps) {
  return (
    <div className="product-detail-options">
      {colors.map((color) => (
        <button
          key={color.slug}
          type="button"
          className="product-detail-swatch"
          style={{ backgroundColor: color.hex }}
          aria-label={color.name}
          title={color.name}
          aria-pressed={selected === color.slug}
          onClick={() => onSelect(color.slug)}
        />
      ))}
    </div>
  )
}

interface SizeOptionsProps {
  sizes: readonly string[]
  selected?: string
  available: (size: string) => boolean
  onSelect: (size: string) => void
}

export function SizeOptions({
  sizes,
  selected,
  available,
  onSelect,
}: SizeOptionsProps) {
  return (
    <div className="product-detail-options">
      {sizes.map((size) => {
        const enabled = available(size)
        return (
          <button
            key={size}
            type="button"
            data-size
            className="product-detail-size"
            aria-label={enabled ? size : `${size}, no disponible`}
            aria-pressed={selected === size}
            disabled={!enabled}
            onClick={() => onSelect(size)}
          >
            {size}
          </button>
        )
      })}
    </div>
  )
}
