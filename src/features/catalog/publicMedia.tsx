import { useState } from 'react'
import type { PublicMedia } from '../../services/catalog/publicCatalog'
import { dataConfig } from '../../services/browserData'
import { mediaSources } from './mediaSources'
import './publicMedia.scss'

const hosts = ['127.0.0.1', 'localhost', '[::1]']

export function PublicImage({
  media,
  alt,
  sizes,
  placeholderRatio,
}: {
  media: PublicMedia | null
  alt: string
  sizes: string
  placeholderRatio?: string
}) {
  const allowDemo =
    dataConfig.mode === 'supabase' &&
    hosts.includes(new URL(dataConfig.url).hostname) &&
    hosts.includes(window.location.hostname)
  const source = media && mediaSources(media, allowDemo)
  const [failed, setFailed] = useState<string>()
  if (!media || !source || failed === source.src)
    return (
      <span
        className="public-image-placeholder"
        style={{
          aspectRatio:
            placeholderRatio ??
            (media ? `${media.width} / ${media.height}` : '4 / 5'),
        }}
      >
        Imagen no disponible
      </span>
    )
  return (
    <img
      {...source}
      sizes={source.srcSet ? sizes : undefined}
      width={media.width}
      height={media.height}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(source.src)}
    />
  )
}
