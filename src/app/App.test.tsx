import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { App } from './App'

test('muestra el encabezado de la aplicación', () => {
  render(<App />)

  expect(
    screen.getByRole('heading', { level: 1, name: 'SEÚL Store' }),
  ).toBeVisible()
})
