import { useParams, useSearchParams } from 'react-router'
import {
  NotFoundPage,
  PageHeading,
} from '../../components/shared/PlaceholderPage'
import { ButtonLink } from '../../components/ui/ButtonLink'
import { useCatalog } from '../catalog/useCatalog'

export function ProductPlaceholderPage() {
  const { slug } = useParams()
  const [params] = useSearchParams()
  const catalog = useCatalog()
  const entries = catalog.data?.filter(({ product }) => product.slug === slug)
  const product = entries?.[0]?.product
  const color = entries?.find(({ color }) => color.slug === params.get('color'))
    ?.color.name

  if (catalog.isPending) return <p role="status">Cargando la colección…</p>
  if (catalog.isError)
    return (
      <p role="alert">
        La colección no se pudo cargar.{' '}
        <button type="button" onClick={() => void catalog.refetch()}>
          Reintentar
        </button>
      </p>
    )
  if (!product) return <NotFoundPage />

  return (
    <>
      <PageHeading title={product.name} />
      {color && <p className="page-note">{color}</p>}
      <p className="page-note">La ficha de producto está en preparación.</p>
      <ButtonLink to="/shop">Volver a la colección</ButtonLink>
    </>
  )
}
