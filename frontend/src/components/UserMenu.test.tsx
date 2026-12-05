import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { User } from '../types'
import { UserMenu } from './UserMenu'

const auth = vi.hoisted(() => ({ user: null as User | null, logout: async () => {} }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }))

const base: User = { id: 1, name: 'Ana Pérez', email: 'ana@example.com', phone: null, role: 'client', barber_id: null, points: 0 }

function renderMenu(user: User | null, route = '/') {
  auth.user = user
  return render(
    <MemoryRouter initialEntries={[route]}>
      <UserMenu />
    </MemoryRouter>,
  )
}

describe('menú de cuenta', () => {
  it('para clientes es un enlace directo a Mi cuenta', () => {
    renderMenu(base)
    expect(screen.getByRole('link', { name: 'Mi cuenta' })).toHaveAttribute('href', '/cuenta')
    expect(screen.queryByRole('button', { name: /menú de cuenta/i })).not.toBeInTheDocument()
  })

  it('para el admin despliega cuenta, panel y administración', async () => {
    renderMenu({ ...base, role: 'admin', permissions: ['*'] })
    const button = screen.getByRole('button', { name: /menú de cuenta/i })
    expect(button).toHaveAttribute('aria-expanded', 'false')

    await userEvent.click(button)

    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('link', { name: /mi cuenta/i })).toHaveAttribute('href', '/cuenta')
    expect(screen.getByRole('link', { name: /panel del día/i })).toHaveAttribute('href', '/panel')
    expect(screen.getByRole('link', { name: /administración/i })).toHaveAttribute('href', '/admin')
    expect(screen.getByRole('button', { name: /cerrar sesión/i })).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('link', { name: /administración/i })).not.toBeInTheDocument()
    expect(button).toHaveFocus()
  })

  it('un barbero sin permisos de admin no ve Administración', async () => {
    renderMenu({ ...base, role: 'barber' })
    await userEvent.click(screen.getByRole('button', { name: /menú de cuenta/i }))

    expect(screen.getByRole('link', { name: /panel del día/i })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /administración/i })).not.toBeInTheDocument()
  })
})
