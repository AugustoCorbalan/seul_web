import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { CatalogEntry } from '../catalog/catalog'
import { ProductSizeGuide } from './ProductSizeGuide'
import type { PurchaseSelectionHandler } from './purchaseSelection'

interface ProductPurchaseProps {
  entry: CatalogEntry
  onPurchase?: PurchaseSelectionHandler
}

export function ProductPurchase({ entry, onPurchase }: ProductPurchaseProps) {
  const [size, setSize] = useState<string>()
  const [quantity, setQuantity] = useState('1')
  const [error, setError] = useState<'size' | 'quantity'>()
  const [simulated, setSimulated] = useState(false)
  const sizeGroup = useRef<HTMLFieldSetElement>(null)
  const quantityInput = useRef<HTMLInputElement>(null)
  const { product, color } = entry
  const sizes = [...new Set(product.variants.map((variant) => variant.size))]
  const count = Number(quantity)
  const validQuantity = Number.isSafeInteger(count) && count >= 1

  function updateQuantity(value: string) {
    setQuantity(value)
    setSimulated(false)
    if (error === 'quantity') setError(undefined)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const variant = product.variants.find(
      (candidate) =>
        candidate.active &&
        candidate.color.slug === color.slug &&
        candidate.size === size,
    )
    if (!variant) {
      setError('size')
      sizeGroup.current
        ?.querySelector<HTMLButtonElement>('button[data-size]:enabled')
        ?.focus()
      return
    }
    if (!validQuantity) {
      setError('quantity')
      quantityInput.current?.focus()
      return
    }
    setError(undefined)
    const selection = {
      productId: product.id,
      variantId: variant.id,
      quantity: count,
    }
    if (onPurchase) onPurchase(selection)
    else setSimulated(true)
  }

  return (
    <form noValidate onSubmit={submit}>
      <div className="product-detail-size-field">
        <fieldset
          ref={sizeGroup}
          className="product-detail-field"
          aria-describedby={
            error === 'size' ? 'product-purchase-error' : undefined
          }
        >
          <legend>Talle: {size ?? 'Seleccioná tu talle'}</legend>
          <div className="product-detail-options">
            {sizes.map((option) => {
              const available = entry.sizes.includes(option)
              return (
                <button
                  key={option}
                  type="button"
                  data-size
                  className="product-detail-size"
                  aria-label={available ? option : `${option}, no disponible`}
                  aria-pressed={size === option}
                  disabled={!available}
                  onClick={() => {
                    setSize(option)
                    setSimulated(false)
                    if (error === 'size') setError(undefined)
                  }}
                >
                  {option}
                </button>
              )
            })}
          </div>
        </fieldset>
        {product.sizeGuide && (
          <div className="product-detail-guide">
            <ProductSizeGuide guide={product.sizeGuide} />
          </div>
        )}
      </div>
      <div className="product-detail-buy">
        <div
          className="product-detail-quantity"
          role="group"
          aria-label="Selector de cantidad"
        >
          <button
            type="button"
            aria-label="Reducir cantidad"
            disabled={!validQuantity || count <= 1}
            onClick={() => updateQuantity(String(count - 1))}
          >
            −
          </button>
          <input
            ref={quantityInput}
            type="number"
            inputMode="numeric"
            min={1}
            max={Number.MAX_SAFE_INTEGER}
            step={1}
            aria-label="Cantidad"
            value={quantity}
            aria-invalid={error === 'quantity' ? true : undefined}
            aria-describedby={
              error === 'quantity' ? 'product-purchase-error' : undefined
            }
            onChange={(event) => updateQuantity(event.target.value)}
          />
          <button
            type="button"
            aria-label="Aumentar cantidad"
            disabled={!validQuantity || count >= Number.MAX_SAFE_INTEGER}
            onClick={() => updateQuantity(String(count + 1))}
          >
            +
          </button>
        </div>
        <button type="submit" className="button-link collection-cta">
          Agregar al carrito <span aria-hidden="true">→</span>
        </button>
      </div>
      {error && (
        <p
          id="product-purchase-error"
          className="product-detail-error"
          role="alert"
        >
          {error === 'size'
            ? 'Seleccioná un talle disponible para continuar.'
            : 'Ingresá una cantidad entera y válida, mayor o igual a 1.'}
        </p>
      )}
      {simulated && (
        <p className="product-detail-notice" role="status">
          Simulación de desarrollo. Selección validada, sin agregar productos al
          carrito.
        </p>
      )}
    </form>
  )
}
