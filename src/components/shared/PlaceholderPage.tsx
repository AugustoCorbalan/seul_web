import { useEffect } from 'react'
import { ButtonLink } from '../ui/ButtonLink'

export function PlaceholderPage({ title }: { title: string }) {
  return (
    <>
      <PageHeading title={title} />
      <p className="page-note">Esta sección está en preparación.</p>
    </>
  )
}

export function NotFoundPage() {
  return (
    <>
      <PageHeading title="Página no encontrada" />
      <ButtonLink to="/">Volver al inicio</ButtonLink>
    </>
  )
}

export function PageHeading({ title }: { title: string }) {
  useEffect(() => {
    document.title = title === 'SEÚL Store' ? title : `${title} | SEÚL`
  }, [title])

  return <h1 className="page-title">{title}</h1>
}
