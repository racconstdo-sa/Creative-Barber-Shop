import { describe, expect, it } from 'vitest'
import { pageTitleFor } from './PageTitle'

describe('título de cada página', () => {
  it('el inicio lleva nombre y lema; el resto, la sección primero', () => {
    expect(pageTitleFor('/', 'Creative', 'Corte limpio')).toBe('Creative · Corte limpio')
    expect(pageTitleFor('/reservar', 'Creative', 'Corte limpio')).toBe('Reservar · Creative')
    expect(pageTitleFor('/pedido/CB-P-1', 'Creative')).toBe('Tu pedido · Creative')
    expect(pageTitleFor('/admin', 'Creative')).toBe('Administración · Creative')
    expect(pageTitleFor('/no-existe', 'Creative')).toBe('Página no encontrada · Creative')
  })
})
