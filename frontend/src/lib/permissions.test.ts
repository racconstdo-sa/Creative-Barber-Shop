import { describe, expect, it } from 'vitest'
import { canAccessAdmin, canUseBarberPanel, isStaff } from './permissions'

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

describe('canAccessAdmin', () => {
  it('admin y recepción entran; cualquier permiso explícito también', () => {
    expect(canAccessAdmin({ role: 'admin', permissions: undefined as never })).toBe(true)
    expect(canAccessAdmin({ role: 'receptionist', permissions: [] })).toBe(true)
    expect(canAccessAdmin({ role: 'barber', permissions: ['reports.view'] })).toBe(true)
    expect(canAccessAdmin({ role: 'barber', permissions: [] })).toBe(false)
    // Solo el panel del barbero no abre el admin (no tendría ninguna sección).
    expect(canAccessAdmin({ role: 'barber', permissions: ['barber.panel'] })).toBe(false)
    expect(canAccessAdmin({ role: 'barber', permissions: ['barber.panel', 'orders.manage'] })).toBe(true)
    expect(canAccessAdmin({ role: 'client', permissions: undefined as never })).toBe(false)
  })
})

describe('isStaff', () => {
  it('incluye barberos y administración, no clientes', () => {
    expect(isStaff({ role: 'barber', permissions: undefined as never })).toBe(true)
    expect(isStaff({ role: 'admin', permissions: ['*'] })).toBe(true)
    expect(isStaff({ role: 'client', permissions: [] })).toBe(false)
  })
})
