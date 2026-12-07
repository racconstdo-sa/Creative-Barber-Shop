import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/render'
import { UsersTab } from './UsersTab'
import { api } from '../../lib/api'
import type { AdminUser } from '../../types'

const user = (id: number, extra: Partial<AdminUser> = {}): AdminUser =>
  ({ id, name: `Usuario ${id}`, email: `u${id}@test`, phone: null, role: 'client', barber_id: null, barber_name: null, permissions: [], overrides: [], ...extra }) as AdminUser

const page = (data: AdminUser[], current = 1, last = 1, total = data.length) => ({
  data, meta: { current_page: current, last_page: last, per_page: 30, total },
  summary: { all: 42, staff: 4, admin: 1, receptionist: 1, barber: 2, client: 38 },
})

const permissions = {
  all: { 'cash.manage': 'Caja', 'orders.manage': 'Pedidos', 'clients.view': 'Ver clientes' },
  roles: { admin: ['*'], receptionist: ['cash.manage'], barber: [], client: [] },
}

beforeEach(() => {
  vi.spyOn(api, 'settings').mockResolvedValue({ data: {} } as never)
  vi.spyOn(api.admin, 'permissions').mockResolvedValue(permissions as never)
  vi.spyOn(api.admin, 'barbers').mockResolvedValue({ data: [{ id: 3, name: 'Diego', is_active: true }] } as never)
})

describe('Admin › Usuarios', () => {
  it('filtra por rol con sus cantidades y carga más usuarios dentro de la lista', async () => {
    const list = vi.spyOn(api.admin, 'users').mockImplementation((async (params: { page?: number } = {}) =>
      (params.page ?? 1) === 1
        ? page(Array.from({ length: 30 }, (_, i) => user(i + 1)), 1, 2, 42)
        : page(Array.from({ length: 12 }, (_, i) => user(i + 31)), 2, 2, 42)) as never)

    renderApp(<UsersTab />, '/admin')

    expect(await screen.findByText('Usuario 1')).toBeInTheDocument()
    expect(await screen.findByText('Usuario 42')).toBeInTheDocument()
    expect(screen.getByText('42 de 42')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Equipo\s*4/ }))
    await waitFor(() => expect(list).toHaveBeenCalledWith(expect.objectContaining({ role: 'staff', page: 1 })))
    expect(screen.getByRole('button', { name: /Equipo/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('edita rol, barbero y ajustes de permisos en la ventana del usuario', async () => {
    vi.spyOn(api.admin, 'users').mockResolvedValue(page([user(5, { role: 'barber', permissions: [] })]) as never)
    const link = vi.spyOn(api.admin, 'updateUserBarber').mockResolvedValue({ message: 'Vinculado.', user: user(5, { role: 'barber', barber_id: 3, barber_name: 'Diego' }) } as never)
    const save = vi.spyOn(api.admin, 'updateUserOverrides').mockResolvedValue({
      message: 'Ajustes guardados.', user: user(5, { role: 'barber', barber_id: 3, permissions: ['cash.manage'], overrides: [{ permission: 'cash.manage', allowed: true }] }),
    } as never)
    renderApp(<UsersTab />, '/admin')

    await userEvent.click(await screen.findByText('Usuario 5'))
    const dialog = screen.getByRole('dialog', { name: 'Usuario 5' })
    expect(within(dialog).getByText(/Sin barbero vinculado: en \/panel/)).toBeInTheDocument()

    await userEvent.selectOptions(within(dialog).getByLabelText('Barbero vinculado'), '3')
    expect(link).toHaveBeenCalledWith(5, 3)
    await waitFor(() => expect(within(dialog).queryByText(/Sin barbero vinculado: en \/panel/)).not.toBeInTheDocument())

    const guardar = within(dialog).getByRole('button', { name: 'Guardar ajustes' })
    expect(guardar).toBeDisabled()
    await userEvent.selectOptions(within(dialog).getByLabelText('Ajuste de Caja'), 'allow')
    await userEvent.click(guardar)
    expect(save).toHaveBeenCalledWith(5, [{ permission: 'cash.manage', allowed: true }])
    expect(await within(dialog).findByText('Caja', { selector: 'p' })).toBeInTheDocument()
  })

  it('los permisos por rol se editan de a un rol y marcan los cambios sin guardar', async () => {
    vi.spyOn(api.admin, 'users').mockResolvedValue(page([user(1)]) as never)
    const update = vi.spyOn(api.admin, 'updateRolePermissions').mockResolvedValue({ message: 'ok' } as never)
    renderApp(<UsersTab />, '/admin')

    await userEvent.click(await screen.findByRole('tab', { name: 'Permisos por rol' }))
    expect(await screen.findByRole('button', { name: /^Recepción/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('checkbox', { name: 'Caja' })).toBeChecked()

    await userEvent.click(screen.getByRole('checkbox', { name: 'Pedidos' }))
    expect(within(screen.getByRole('button', { name: /^Recepción/ })).getByLabelText('con cambios sin guardar')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Guardar Recepción' }))
    expect(update).toHaveBeenCalledWith({ role: 'receptionist', permissions: ['cash.manage', 'orders.manage'] })
  })
})
