import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { App } from './App'

function renderAt(path: string) {
  window.history.replaceState(null, '', path)
  return render(<App />)
}

test('la tienda vincula el seguimiento desde el menú, el acceso mobile y el footer', () => {
  renderAt('/')

  expect(
    screen.getByRole('heading', { level: 1, name: /no es solo vestir bien/i }),
  ).toBeVisible()
  const header = screen.getByRole('banner')
  expect(
    within(header).getByRole('link', { name: 'Envíos a todo el país' }),
  ).toHaveAttribute('href', '/policies/envios')
  const navigation = within(header).getByRole('navigation', {
    name: 'Navegación principal',
  })
  const footer = screen.getByRole('contentinfo')
  const tracking = { name: 'Seguir mi pedido' }

  expect(within(navigation).getByRole('link', tracking)).toHaveAttribute(
    'href',
    '/track',
  )
  expect(within(header).getAllByRole('link', tracking)).toHaveLength(2)
  expect(within(footer).getByRole('link', tracking)).toHaveAttribute(
    'href',
    '/track',
  )
  expect(
    within(footer).getByRole('link', { name: 'Tabla de talles' }),
  ).toHaveAttribute('href', '/size-guide')
  expect(within(header).queryByText(/tabla de talles/i)).not.toBeInTheDocument()
  expect(
    screen.getByRole('link', { name: 'Saltar al contenido' }),
  ).toHaveAttribute('href', '#contenido')
})

test('Escape cierra el menú mobile y restaura el foco al botón', () => {
  renderAt('/')

  const toggle = screen.getByRole('button', { name: 'Abrir menú' })
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(
    screen.queryByRole('navigation', { name: 'Menú mobile' }),
  ).not.toBeInTheDocument()

  fireEvent.click(toggle)
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  const menu = screen.getByRole('navigation', { name: 'Menú mobile' })
  const link = within(menu).getByRole('link', { name: 'Nosotros' })
  link.focus()
  fireEvent.keyDown(link, { key: 'Escape' })

  expect(toggle).toHaveFocus()
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(menu).not.toBeVisible()
})

test('una elección del menú mobile cierra el menú y lleva el foco al contenido', () => {
  renderAt('/')
  fireEvent.click(screen.getByRole('button', { name: 'Abrir menú' }))
  const menu = screen.getByRole('navigation', { name: 'Menú mobile' })

  fireEvent.click(within(menu).getByRole('link', { name: 'Seguir mi pedido' }))

  const main = screen.getByRole('main')
  expect(
    within(main).getByRole('heading', { name: 'Seguir mi pedido' }),
  ).toBeVisible()
  expect(main).toHaveFocus()
  expect(document.title).toBe('Seguir mi pedido | SEÚL')
  expect(screen.getByRole('button', { name: 'Abrir menú' })).toHaveAttribute(
    'aria-expanded',
    'false',
  )
  const navigation = screen.getByRole('navigation', {
    name: 'Navegación principal',
  })
  expect(
    within(navigation).getByRole('link', { name: 'Seguir mi pedido' }),
  ).toHaveAttribute('aria-current', 'page')
})

test('el panel demo tiene navegación independiente y permite volver a la tienda', () => {
  renderAt('/admin/productos')
  expect(
    screen.queryByRole('navigation', { name: 'Navegación principal' }),
  ).not.toBeInTheDocument()
  expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument()
  expect(screen.getByText(/modo demostración/i)).toBeVisible()
  expect(document.querySelector('meta[name="robots"]')).toHaveAttribute(
    'content',
    'noindex, nofollow',
  )

  const menu = screen.getByRole('navigation', { name: 'Administración' })
  expect(within(menu).getByRole('link', { name: 'Productos' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  expect(
    within(menu).getByRole('link', { name: 'Dashboard' }),
  ).not.toHaveAttribute('aria-current')

  fireEvent.click(within(menu).getByRole('link', { name: 'Inventario' }))
  expect(screen.getByRole('heading', { name: 'Inventario' })).toBeVisible()
  expect(screen.getByRole('main')).toHaveFocus()

  fireEvent.click(screen.getByRole('link', { name: 'Volver a la tienda' }))
  expect(
    screen.getByRole('heading', { name: /no es solo vestir bien/i }),
  ).toBeVisible()
  expect(screen.getByRole('main')).toHaveFocus()
  expect(document.querySelector('meta[name="robots"]')).toBeNull()
})

test('el footer abre las páginas de talles y de ayuda con el layout de tienda', () => {
  renderAt('/')
  const footer = screen.getByRole('contentinfo')

  fireEvent.click(within(footer).getByRole('link', { name: 'Tabla de talles' }))
  expect(
    screen.getByRole('heading', { level: 1, name: 'Tabla de talles' }),
  ).toBeVisible()

  fireEvent.click(
    within(footer).getByRole('link', { name: 'Cambios y devoluciones' }),
  )
  expect(
    screen.getByRole('heading', { level: 1, name: 'Cambios y devoluciones' }),
  ).toBeVisible()
  expect(screen.getByRole('main')).toHaveFocus()
  expect(footer).toBeVisible()
})

test.each([
  ['/policies/no-existe', 'Volver al inicio', /no es solo vestir bien/i],
  ['/admin/no-existe', 'Volver al panel', 'Resumen comercial'],
])(
  'una ruta desconocida (%s) ofrece una salida dentro del layout',
  (path, link, heading) => {
    renderAt(path)

    expect(
      screen.getByRole('heading', { name: 'Página no encontrada' }),
    ).toBeVisible()
    fireEvent.click(screen.getByRole('link', { name: link }))
    expect(screen.getByRole('heading', { name: heading })).toBeVisible()
  },
)
