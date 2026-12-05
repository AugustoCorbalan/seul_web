import { MediaDialog } from '../../components/ui/MediaDialog'
import type { CatalogSizeGuide } from '../catalog/catalog'

export function ProductSizeGuide({ guide }: { guide: CatalogSizeGuide }) {
  return (
    <MediaDialog
      title="Guía de talles"
      label="Guía de talles"
      trigger="Guía de talles"
      triggerClassName="product-detail-text-link"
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
