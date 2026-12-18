import { expect, it, vi } from 'vitest'
import { createPublicCatalog } from './publicCatalog'
import { initialFilters } from '../../features/catalog/publicQueries'
import { mediaSources } from '../../features/catalog/mediaSources'

const common = {
  slug: 'remera',
  name: 'Remera',
  featured: true,
  category: { slug: 'remeras', name: 'Remeras' },
  priceMinor: 0,
  currency: 'ARS',
}
const card = {
  ...common,
  color: { slug: 'azul', name: 'Azul', hex: null },
  sizes: ['M'],
  image: null,
}

it('propaga filtros y orden al servidor y conserva el total global', async () => {
  const read = vi.fn(async () => ({
    items: [card],
    total: 21,
    page: 2,
    pageSize: 20,
  }))
  const signal = new AbortController().signal
  const result = await createPublicCatalog(read).list(
    {
      ...initialFilters,
      page: 2,
      q: 'remera azul',
      sort: 'za',
      colors: ['azul'],
      sizes: ['M'],
      category: 'remeras',
      collection: 'essentials',
    },
    signal,
  )
  expect(read).toHaveBeenCalledWith(
    {
      name: 'list_products',
      args: {
        page: 2,
        page_size: 20,
        q: 'remera azul',
        sort: 'za',
        colors: ['azul'],
        sizes: ['M'],
        category: 'remeras',
        collection: 'essentials',
      },
    },
    signal,
  )
  expect(result.total).toBe(21)
  expect(result.items[0].priceMinor).toBe(0)
})

it('mantiene páginas vacías, diferencia una ficha inexistente y rechaza DTO inconsistentes', async () => {
  const read = vi
    .fn()
    .mockResolvedValueOnce({ items: [], total: 4, page: 2, pageSize: 20 })
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ items: [card], total: 0, page: 1, pageSize: 20 })
  const repository = createPublicCatalog(read)
  await expect(
    repository.list({ ...initialFilters, page: 2 }),
  ).resolves.toMatchObject({ items: [], total: 4 })
  await expect(repository.detail('ausente')).resolves.toBeNull()
  await expect(repository.list(initialFilters)).rejects.toMatchObject({
    code: 'invalid_response',
  })
})

it('no acepta respuestas tardías tras cancelar una consulta ni usa fallback', async () => {
  const controller = new AbortController()
  const read = vi.fn(async () => {
    controller.abort()
    return null
  })
  await expect(
    createPublicCatalog(read).detail('remera', controller.signal),
  ).rejects.toMatchObject({ name: 'AbortError' })
  await expect(
    createPublicCatalog(async () => {
      throw new Error('red')
    }).detail('remera'),
  ).rejects.toMatchObject({ code: 'unavailable' })
})

it('valida la disponibilidad cualitativa y conserva el precio efectivo cero', async () => {
  const variant = {
    id: '114ca830-4f04-473a-be47-6732877eb04f',
    size: 'M',
    color: card.color,
    priceMinor: 0,
    availability: 'low_stock',
  }
  const dto = {
    ...common,
    description: null,
    details: null,
    comparePriceMinor: null,
    collections: [],
    variants: [variant],
    photos: [],
    sizeGuide: null,
  }
  await expect(
    createPublicCatalog(async () => dto).detail('remera'),
  ).resolves.toMatchObject({
    variants: [{ priceMinor: 0, availability: 'low_stock' }],
  })
  await expect(
    createPublicCatalog(async () => ({
      ...dto,
      variants: [{ ...variant, availability: 3 }],
    })).detail('remera'),
  ).rejects.toMatchObject({ code: 'invalid_response' })
})

it('usa solamente candidatos comerciales de la misma copia y rechaza originales o demo remoto', () => {
  const url = (size: number) =>
    `https://res.cloudinary.com/seul-test/image/upload/t_seul_w${size}/q_auto/f_auto/v42/seul/commercial/${'a'.repeat(32)}.webp`
  const image = {
    reference: url(400),
    width: 1200,
    height: 800,
    renditions: [
      { url: url(400), width: 400 },
      { url: url(800), width: 800 },
      { url: url(1600), width: 1200 },
    ],
  }
  expect(mediaSources(image, false)).toEqual({
    src: url(400),
    srcSet: `${url(400)} 400w, ${url(800)} 800w, ${url(1600)} 1200w`,
  })
  expect(
    mediaSources(
      { ...image, reference: url(400).replace('/upload/', '/authenticated/') },
      true,
    ),
  ).toBeNull()
  expect(
    mediaSources(
      {
        ...image,
        renditions: [
          ...image.renditions.slice(0, 2),
          { url: url(1600).replace('v42', 'v43'), width: 1200 },
        ],
      },
      false,
    ),
  ).toBeNull()
  const demo = { ...image, reference: 'demo:essential-blanco', renditions: [] }
  expect(mediaSources(demo, false)).toBeNull()
  expect(mediaSources(demo, true)?.src).toBeTruthy()
})
