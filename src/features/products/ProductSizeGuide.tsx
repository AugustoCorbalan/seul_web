import { MediaDialog } from '../../components/ui/MediaDialog'
import type { CatalogSizeGuide } from '../catalog/catalog'
import './ProductSizeGuide.scss'

export function ProductSizeGuide({
  guide,
  trigger = 'Guía de talles',
  triggerClassName = 'product-detail-text-link',
}: {
  guide: CatalogSizeGuide
  trigger?: string
  triggerClassName?: string
}) {
  return (
    <MediaDialog
      title="Guía de talles"
      label={trigger}
      trigger={trigger}
      triggerClassName={triggerClassName}
    >
      <img {...guide.image} alt={guide.alt} loading="lazy" />
      <div className="product-detail-guide-data">
        <table>
          <caption>Medidas de la tabla original</caption>
          <thead>
            <tr>
              <th scope="col">Talle</th>
              <th scope="col">Ancho</th>
              <th scope="col">Largo</th>
            </tr>
          </thead>
          <tbody>
            {guide.measurements.map(({ size, width, length }) => (
              <tr key={size}>
                <th scope="row">{size}</th>
                <td>{width}</td>
                <td>{length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </MediaDialog>
  )
}
