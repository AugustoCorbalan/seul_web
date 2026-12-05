import { useState } from 'react'
import { MediaDialog } from '../../components/ui/MediaDialog'
import type { CatalogPhoto } from '../catalog/catalog'

export function ProductGallery({
  photos,
}: {
  photos: readonly CatalogPhoto[]
}) {
  const [index, setIndex] = useState(0)
  const photo = photos[index] ?? photos[0]

  return (
    <section
      className="product-detail-gallery"
      aria-label="Galería del producto"
    >
      <div
        className="product-detail-thumbs"
        role="group"
        aria-label="Miniaturas"
      >
        {photos.map(({ src, label }, photoIndex) => (
          <button
            type="button"
            key={`${src}:${photoIndex}`}
            aria-label={label}
            aria-pressed={index === photoIndex}
            onClick={() => setIndex(photoIndex)}
          >
            <img src={src} alt="" width={72} height={72} />
          </button>
        ))}
      </div>
      <div className="product-detail-photo">
        <img
          src={photo.src}
          alt={photo.alt}
          width={photo.width}
          height={photo.height}
          fetchPriority="high"
        />
        <MediaDialog
          title="Fotografía ampliada"
          label="Ampliar fotografía"
          trigger={
            <>
              <span aria-hidden="true">＋</span> Ampliar
            </>
          }
          triggerClassName="product-detail-zoom"
          wide
        >
          <img
            src={photo.src}
            alt={photo.alt}
            width={photo.width}
            height={photo.height}
            loading="lazy"
          />
        </MediaDialog>
      </div>
      {photo.caption && (
        <p className="product-detail-caption" aria-live="polite">
          {photo.caption}
        </p>
      )}
    </section>
  )
}
