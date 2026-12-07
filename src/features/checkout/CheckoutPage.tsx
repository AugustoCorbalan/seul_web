import { useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import type { UseFormReturn } from 'react-hook-form'
import { Link } from 'react-router'
import { PageHeading } from '../../components/shared/PlaceholderPage'
import { ButtonLink } from '../../components/ui/ButtonLink'
import { Icon } from '../../components/ui/Icon'
import { CartAmounts, CartEmpty, CartNotices } from '../cart/CartContents'
import { lineKey } from '../cart/cart'
import { cartLogistics } from '../cart/cartDelivery'
import { useCart } from '../cart/useCart'
import { formatArs } from '../catalog/collection'
import { matchingQuote, prepareCheckout } from './checkoutRequest'
import { checkoutResolver, destination, provinces } from './checkoutSchema'
import type { CheckoutFields, CheckoutValues } from './checkoutSchema'
import { simulateCheckout } from './simulateCheckout'
import './CheckoutPage.scss'

type Form = UseFormReturn<CheckoutFields, unknown, CheckoutValues>
type FieldName = Exclude<keyof CheckoutFields, 'method'>

function Field({
  form,
  name,
  label,
  autoComplete,
  type,
  optional,
  wide,
  onEdit,
}: {
  form: Form
  name: FieldName
  label: string
  autoComplete?: string
  type?: string
  optional?: boolean
  wide?: boolean
  onEdit?: (value: string, previous: string | undefined) => void
}) {
  const field = form.register(name)
  const id = `checkout-${name}`
  const error = form.formState.errors[name]?.message
  const props = {
    ...field,
    id,
    autoComplete,
    required: !optional,
    'aria-invalid': !!error,
    'aria-describedby': error ? `${id}-error` : undefined,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      onEdit?.(event.target.value, form.getValues(name))
      void field.onChange(event)
    },
  }
  return (
    <div
      className={
        wide ? 'checkout-field checkout-field--wide' : 'checkout-field'
      }
    >
      <label htmlFor={id}>
        {label}
        {optional && ' (opcional)'}
      </label>
      {name === 'province' ? (
        <select {...props}>
          <option value="">Seleccioná una provincia</option>
          {provinces.map((province) => (
            <option key={province}>{province}</option>
          ))}
        </select>
      ) : (
        <input {...props} type={type ?? 'text'} />
      )}
      {error && (
        <small id={`${id}-error`} className="cart-error" role="alert">
          {error}
        </small>
      )}
    </div>
  )
}

export function CheckoutPage() {
  const cart = useCart()
  const form = useForm<CheckoutFields, unknown, CheckoutValues>({
    resolver: checkoutResolver,
    defaultValues: {
      method: cart.state.delivery.method,
      postalCode: cart.state.delivery.postalCode,
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      province: '',
      city: '',
      street: '',
      number: '',
      apartment: '',
      references: '',
    },
  })
  const method = useWatch({ control: form.control, name: 'method' })
  const postalCode =
    useWatch({ control: form.control, name: 'postalCode' }) ?? ''
  const quote = matchingQuote(cart.state.delivery, postalCode)
  const busy = form.formState.isSubmitting
  const blocked =
    cart.loading || cart.catalogError || cart.lines.some(({ issue }) => issue)
  const [result, setResult] = useState<'success' | 'error'>()
  const inFlight = useRef(false)

  function calculateShipping() {
    const parsed = destination.safeParse(form.getValues())
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as 'province' | 'city' | 'postalCode'
        form.setError(field, { type: issue.code, message: issue.message })
      }
      form.setFocus(
        parsed.error.issues[0].path[0] as 'province' | 'city' | 'postalCode',
      )
      return
    }
    form.clearErrors(['province', 'city', 'postalCode'])
    cart.setPostalCode(parsed.data.postalCode)
    cart.quote()
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current || blocked) return
    inFlight.current = true
    setResult(undefined)
    void form
      .handleSubmit(async (values) => {
        if (
          values.method === 'shipping' &&
          !matchingQuote(cart.state.delivery, values.postalCode)
        ) {
          form.setError(
            'postalCode',
            { type: 'quote', message: 'Calculá el envío para continuar.' },
            { shouldFocus: true },
          )
          return
        }
        try {
          const request = prepareCheckout(
            values,
            cart.lines,
            cart.state.delivery,
            crypto.randomUUID(),
          )
          if (!request) throw new Error('Invalid checkout')
          await simulateCheckout(request)
          setResult('success')
        } catch {
          setResult('error')
        }
      })(event)
      .finally(() => {
        inFlight.current = false
      })
  }

  const updateDestination = (value: string, previous: string | undefined) => {
    if (previous?.trim() && value.trim() !== previous.trim()) {
      cart.setPostalCode(postalCode)
    }
  }

  return (
    <div className="checkout-page">
      <nav className="cart-crumb" aria-label="Migas de pan">
        <Link to="/">Inicio</Link> / <Link to="/cart">Carrito</Link> /{' '}
        <span aria-current="page">Checkout</span>
      </nav>
      <div className="checkout-intro">
        <p className="collection-eyebrow">Finalizá tu compra</p>
        <PageHeading title="Datos de compra" />
        <p>No necesitás crear una cuenta.</p>
      </div>
      <CartNotices />
      {!cart.lines.length ? (
        <CartEmpty />
      ) : blocked ? (
        <ButtonLink to="/cart">Volver al carrito</ButtonLink>
      ) : (
        <form className="checkout-layout" noValidate onSubmit={submit}>
          <div>
            <fieldset className="checkout-panel">
              <legend>
                <span aria-hidden="true">01</span> Datos de contacto
              </legend>
              <div className="checkout-fields">
                <Field
                  form={form}
                  name="email"
                  label="Correo electrónico"
                  type="email"
                  autoComplete="email"
                  wide
                />
                <Field
                  form={form}
                  name="firstName"
                  label="Nombre"
                  autoComplete="given-name"
                />
                <Field
                  form={form}
                  name="lastName"
                  label="Apellido"
                  autoComplete="family-name"
                />
                <Field
                  form={form}
                  name="phone"
                  label="Teléfono"
                  type="tel"
                  autoComplete="tel"
                  wide
                />
              </div>
              <p className="cart-note checkout-notice">
                Te enviaremos las novedades de tu pedido por email.
              </p>
            </fieldset>
            <fieldset className="checkout-panel">
              <legend>
                <span aria-hidden="true">02</span> Entrega
              </legend>
              <label className="checkout-method">
                <input
                  type="radio"
                  value="shipping"
                  {...form.register('method', {
                    onChange: () => {
                      cart.setMethod('shipping')
                      form.clearErrors()
                    },
                  })}
                />
                <span>
                  <strong>Envío a domicilio</strong>
                  <small>{cartLogistics.carrier} · Envíos a todo el país</small>
                </span>
              </label>
              <label className="checkout-method">
                <input
                  type="radio"
                  value="pickup"
                  {...form.register('method', {
                    onChange: () => {
                      cart.setMethod('pickup')
                      form.clearErrors()
                    },
                  })}
                />
                <span>
                  <strong>Retiro presencial · Sin costo</strong>
                  <small>
                    {cartLogistics.pickup.venue} · Alta Gracia, Córdoba
                  </small>
                </span>
              </label>
              {method === 'pickup' ? (
                <div className="checkout-pickup">
                  <p>
                    <strong>{cartLogistics.pickup.venue}</strong>
                    <br />
                    {cartLogistics.pickup.address}
                  </p>
                  <p>
                    Te avisaremos por email cuando tu pedido esté listo para
                    retirar.
                  </p>
                </div>
              ) : (
                <>
                  <div className="checkout-fields checkout-address">
                    <Field
                      form={form}
                      name="province"
                      label="Provincia"
                      autoComplete="shipping address-level1"
                      onEdit={updateDestination}
                    />
                    <Field
                      form={form}
                      name="city"
                      label="Localidad"
                      autoComplete="shipping address-level2"
                      onEdit={updateDestination}
                    />
                    <Field
                      form={form}
                      name="street"
                      label="Calle"
                      autoComplete="shipping address-line1"
                      wide
                    />
                    <Field form={form} name="number" label="Número" />
                    <Field
                      form={form}
                      name="apartment"
                      label="Piso / departamento"
                      autoComplete="shipping address-line2"
                      optional
                    />
                    <Field
                      form={form}
                      name="postalCode"
                      label="Código postal"
                      autoComplete="shipping postal-code"
                      onEdit={(value) => {
                        if (
                          value.trim().toUpperCase() !==
                          postalCode.trim().toUpperCase()
                        )
                          cart.setPostalCode(value)
                      }}
                    />
                    <Field
                      form={form}
                      name="references"
                      label="Referencias"
                      optional
                    />
                  </div>
                  <div className="checkout-quote">
                    <button
                      className="button-link cart-secondary"
                      type="button"
                      onClick={calculateShipping}
                    >
                      Calcular envío
                    </button>
                    <p className="cart-note" role="status">
                      {quote
                        ? `Estimación simulada: ${formatArs(quote.amountMinor)}.`
                        : 'Calculá el envío simulado para continuar.'}
                    </p>
                  </div>
                </>
              )}
            </fieldset>
            <Link className="cart-text-button" to="/cart">
              ← Volver al carrito
            </Link>
          </div>
          <aside
            className="checkout-summary"
            aria-labelledby="checkout-summary-title"
          >
            <h2 id="checkout-summary-title">Resumen del pedido</h2>
            <ul className="checkout-items">
              {cart.lines.map(
                ({ selection, product, variant }) =>
                  product &&
                  variant && (
                    <li key={lineKey(selection)}>
                      <img
                        {...variant.color.image}
                        alt={`${product.name} ${variant.color.name}`}
                      />
                      <div>
                        <strong>{product.name}</strong>
                        <p>
                          {variant.color.name} · Talle {variant.size} ·{' '}
                          {selection.quantity} u.
                        </p>
                        <p>{formatArs(product.priceMinor)} por unidad</p>
                      </div>
                      <strong>
                        {formatArs(product.priceMinor * selection.quantity)}
                      </strong>
                    </li>
                  ),
              )}
            </ul>
            <CartAmounts section="checkout" />
            <button
              className="button-link collection-cta"
              type="submit"
              disabled={busy}
            >
              Continuar a Mercado Pago <span aria-hidden="true">→</span>
            </button>
            <div className="checkout-payment-note">
              <strong>Mercado Pago</strong>
              <p>
                <Icon name="lock" /> Pago seguro con Mercado Pago.
              </p>
              <small>
                Podrás elegir tu medio de pago en el siguiente paso.
              </small>
              <small>Simulación local. No se realizará ningún cobro.</small>
              <small>
                Las notificaciones por email estarán disponibles más adelante.
              </small>
            </div>
            {busy && <p role="status">Procesando la simulación…</p>}
            {result === 'success' && (
              <p className="checkout-result" role="status">
                Simulación completada. No se realizó un pago ni se creó un
                pedido real. Tu carrito sigue disponible.
              </p>
            )}
            {result === 'error' && (
              <p className="cart-error" role="alert">
                No se pudo completar la simulación. Volvé a intentar.
              </p>
            )}
          </aside>
        </form>
      )}
    </div>
  )
}
