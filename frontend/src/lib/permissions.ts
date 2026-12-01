import type { User } from '../types'

/** Misma regla que el backend: permiso `barber.panel` (o acceso total `*`). */
export function canUseBarberPanel(user: Pick<User, 'role' | 'permissions'>): boolean {
  const perms = user.permissions
  if (!perms) return user.role === 'admin' || user.role === 'barber'
  return perms.includes('*') || perms.includes('barber.panel')
}
