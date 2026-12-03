import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { useAuth } from './AuthContext'
import { renderApp } from '../test/render'
import { api, tokenStore } from '../lib/api'

function Probe() {
  const { user, loading } = useAuth()
  if (loading) return <p>cargando</p>
  return <p>{user ? `sesión de ${user.email}` : 'sin sesión'}</p>
}

function respond(status: number, body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('sesión cerrada desde otro lado', () => {
  it('un 401 cierra la sesión en la app y avisa una sola vez', async () => {
    tokenStore.set('token-viejo')
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/auth/me')) {
        return respond(200, { user: { id: 1, name: 'Admin', email: 'admin@test', role: 'admin' }, balance: 0 })
      }
      if (url.includes('/admin/')) return respond(401, { message: 'Unauthenticated.' })
      return respond(200, { data: {} })
    })
    vi.stubGlobal('fetch', fetchMock)

    renderApp(<Probe />)
    expect(await screen.findByText('sesión de admin@test')).toBeInTheDocument()

    // Dos pedidos del panel rechazados a la vez (como al abrir Pedidos).
    await Promise.allSettled([api.admin.orders(), api.admin.orders()])

    await waitFor(() => expect(screen.getByText('sin sesión')).toBeInTheDocument())
    expect(tokenStore.get()).toBeNull()
    expect(screen.getAllByText('Tu sesión se cerró. Iniciá sesión de nuevo para continuar.')).toHaveLength(1)
  })
})
