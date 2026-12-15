import type { PublicMedia } from '../../services/catalog/publicCatalog'
import white from '../../../assets/products/essential-blanco.webp'
import gray from '../../../assets/products/essential-gris-melange.webp'
import blue from '../../../assets/products/essential-azul-marino.webp'
import black from '../../../assets/products/essential-negro.webp'
import detail from '../../../assets/products/detalle-dtf.webp'
import guide from '../../../assets/references/tabla-talles.webp'

const demo = new Map([
  ['demo:essential-blanco', white],
  ['demo:essential-gris-melange', gray],
  ['demo:essential-azul-marino', blue],
  ['demo:essential-negro', black],
  ['demo:detalle-dtf', detail],
  ['demo:tabla-talles', guide],
])
const commercial =
  /^https:\/\/res\.cloudinary\.com\/[a-z][a-z0-9-]+\/image\/upload\/t_seul_w(400|800|1600)\/q_auto\/f_auto\/(v[1-9]\d*\/seul\/commercial\/[a-f0-9]{32}\.(?:jpg|png|webp))$/
export function mediaSources(media: PublicMedia, allowDemo: boolean) {
  if (allowDemo && media.renditions.length === 0) {
    const src = demo.get(media.reference)
    if (src) return { src }
  }
  const first = commercial.exec(media.reference)
  if (!first || media.renditions[0]?.url !== media.reference) return null
  let previous = 0
  const candidates: string[] = []
  for (const { url, width } of media.renditions) {
    const candidate = commercial.exec(url)
    if (
      !candidate ||
      candidate[2] !== first[2] ||
      url.split('/')[3] !== media.reference.split('/')[3] ||
      width <= previous ||
      width !== Math.min(Number(candidate[1]), media.width)
    )
      return null
    candidates.push(`${url} ${width}w`)
    previous = width
  }
  return { src: media.reference, srcSet: candidates.join(', ') }
}
