import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { PublicImage } from './publicMedia'

it('reserva espacio y usa los candidatos del backend hasta que la imagen falla', () => {
  const url = (size: number) =>
    `https://res.cloudinary.com/seul-test/image/upload/t_seul_w${size}/q_auto/f_auto/v42/seul/commercial/${'a'.repeat(32)}.webp`
  const sizes = '(max-width: 900px) 50vw, 33vw'
  render(
    <PublicImage
      media={{
        reference: url(400),
        width: 1000,
        height: 600,
        renditions: [
          { url: url(400), width: 400 },
          { url: url(800), width: 800 },
          { url: url(1600), width: 1000 },
        ],
      }}
      alt="Remera"
      sizes={sizes}
      placeholderRatio="4 / 5"
    />,
  )
  const image = screen.getByRole('img', { name: 'Remera' })
  expect(image).toHaveAttribute('width', '1000')
  expect(image).toHaveAttribute('height', '600')
  expect(image).toHaveAttribute('sizes', sizes)
  expect(image).toHaveAttribute(
    'srcset',
    `${url(400)} 400w, ${url(800)} 800w, ${url(1600)} 1000w`,
  )
  fireEvent.error(image)
  expect(screen.getByText('Imagen no disponible')).toHaveStyle({
    aspectRatio: '4 / 5',
  })
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
})
