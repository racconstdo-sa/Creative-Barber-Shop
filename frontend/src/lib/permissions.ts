import type { User } from '../types'

/** Misma regla que el backend: permiso `barber.panel` (o acceso total `*`). */
export function canUseBarberPanel(user: Pick<User, 'role' | 'permissions'>): boolean {
  const perms = user.permissions
  if (!perms) return user.role === 'admin' || user.role === 'barber'
  return perms.includes('*') || perms.includes('barber.panel')
}

/**
 * Quién puede abrir /admin: admin, recepción o quien tenga algún permiso del panel de
 * administración. Solo `barber.panel` no alcanza: con eso se usa el Panel del día, y en el
 * admin no tendría ninguna sección (veía errores de "No tenés permiso").
 */
export function canAccessAdmin(user: Pick<User, 'role' | 'permissions'>): boolean {
  if (user.role === 'admin' || user.role === 'receptionist') return true
  return (user.permissions ?? []).some((permission) => permission !== 'barber.panel')
}

/** Barberos, recepción y administración: ven el menú de cuenta con accesos al panel y al admin. */
export function isStaff(user: Pick<User, 'role' | 'permissions'>): boolean {
  return canUseBarberPanel(user) || canAccessAdmin(user)
}
