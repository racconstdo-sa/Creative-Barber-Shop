import { describe, expect, it } from 'vitest'
import { canUseBarberPanel } from './permissions'

describe('canUseBarberPanel', () => {
  it('usa los permisos resueltos por el backend', () => {
    expect(canUseBarberPanel({ role: 'client', permissions: ['barber.panel'] })).toBe(true)
    expect(canUseBarberPanel({ role: 'barber', permissions: [] })).toBe(false)
    expect(canUseBarberPanel({ role: 'receptionist', permissions: ['*'] })).toBe(true)
  })

  it('sin permisos cargados cae al rol', () => {
    expect(canUseBarberPanel({ role: 'barber', permissions: undefined as never })).toBe(true)
    expect(canUseBarberPanel({ role: 'client', permissions: undefined as never })).toBe(false)
  })
})
