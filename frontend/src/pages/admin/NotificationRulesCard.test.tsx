import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/render'
import { api } from '../../lib/api'
import { NotificationsTab } from './NotificationsTab'
import type { NotificationRuleSettings } from '../../types'

const settings: NotificationRuleSettings = {
  rules: [
    { key: 'staff.order_created', label: 'Pedido nuevo', group: 'Equipo', audience: 'staff', when: 'Cuando entra un pedido.', enabled: true, permission: 'orders.manage', permission_label: 'Pedidos', has_template: true, email_only: false, user_ids: [] },
    { key: 'staff.appointment_created', label: 'Reserva nueva', group: 'Equipo', audience: 'staff', when: 'Cuando se reserva.', enabled: true, permission: 'appointments.manage', permission_label: 'Citas', has_template: true, email_only: false, user_ids: [], only_customers: true },
    { key: 'loyalty.points_earned', label: 'Puntos acreditados', group: 'Puntos', audience: 'client', when: 'Al validar un corte.', enabled: true, permission: null, permission_label: null, has_template: true, email_only: false, near_threshold: 100 },
    { key: 'barber.appointment_created', label: 'Turno nuevo', group: 'Barberos', audience: 'barber', when: 'Cuando le reservan.', enabled: true, permission: null, permission_label: null, has_template: false, email_only: false },
  ],
  staff: [
    { id: 1, name: 'Admin', role: 'admin', channel: 'whatsapp', contact: '+502 5555 0001', permissions: ['orders.manage', 'appointments.manage'] },
    { id: 5, name: 'Recepción', role: 'receptionist', channel: 'email', contact: 'r@test', permissions: ['orders.manage', 'appointments.manage'] },
  ],
}

beforeEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  vi.spyOn(api.admin, 'notificationLogs').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, per_page: 25, total: 0 }, summary: {} })
})

describe('reglas de notificaciones', () => {
  it('sin permiso de configuración solo se ve el registro', async () => {
    renderApp(<NotificationsTab />)
    expect(await screen.findByRole('button', { name: 'Enviar pendientes' })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Reglas' })).not.toBeInTheDocument()
  })

  it('apaga un aviso, elige a quién le llega, ajusta el umbral y guarda', async () => {
    vi.spyOn(api.admin, 'notificationRules').mockResolvedValue({ data: settings })
    const save = vi.spyOn(api.admin, 'saveNotificationRules').mockResolvedValue({ message: 'Reglas guardadas.', data: settings })
    renderApp(<NotificationsTab canConfigure />)

    await userEvent.click(screen.getByRole('tab', { name: 'Reglas' }))
    const team = await screen.findByRole('region', { name: 'Avisos al equipo' })
    expect(within(team).getAllByText(/todos con permiso de/i)).toHaveLength(2)

    // Sacar a Recepción del aviso de pedidos: le queda solo al admin.
    const orderRow = within(team).getByText('Pedido nuevo').closest('div.space-y-3') as HTMLElement
    await userEvent.click(within(orderRow).getByRole('button', { name: /Recepción/ }))
    expect(within(orderRow).getByText(/le llega a 1 persona/i)).toBeInTheDocument()

    await userEvent.click(within(team).getByRole('checkbox', { name: /Reserva nueva/ }))
    const threshold = screen.getByRole('spinbutton', { name: /cerca de un premio/i })
    await userEvent.clear(threshold)
    await userEvent.type(threshold, '150')

    await userEvent.click(screen.getByRole('button', { name: 'Guardar reglas' }))
    await waitFor(() => expect(save).toHaveBeenCalled())
    const sent = save.mock.calls[0][0]
    expect(sent['staff.order_created']).toEqual({ enabled: true, user_ids: [1] })
    expect(sent['staff.appointment_created']).toMatchObject({ enabled: false })
    expect(sent['loyalty.points_earned']).toEqual({ enabled: true, near_threshold: 150 })
    expect(sent['barber.appointment_created']).toEqual({ enabled: true })
  })

  it('«Editar texto» abre ese mensaje en Mensajes', async () => {
    vi.spyOn(api.admin, 'notificationRules').mockResolvedValue({ data: settings })
    vi.spyOn(api.admin, 'messageTemplates').mockResolvedValue({ data: {
      cover_image: null, cover_version: 'x', has_cover: false, max_length: 1000,
      templates: [
        { key: 'appointment.created', label: 'Cita reservada', group: 'Citas', when: 'Al reservar.', vars: [], body: 'Cita {codigo}', default_body: 'Cita {codigo}', customized: false, cover: false },
        { key: 'loyalty.points_earned', label: 'Puntos acreditados', group: 'Puntos', when: 'Al validar.', vars: [], body: 'Sumaste {puntos}', default_body: 'Sumaste {puntos}', customized: false, cover: false },
      ],
    } })
    renderApp(<NotificationsTab canConfigure />)

    await userEvent.click(screen.getByRole('tab', { name: 'Reglas' }))
    const clients = await screen.findByRole('region', { name: 'Avisos a clientes' })
    await userEvent.click(within(clients).getByRole('button', { name: 'Editar texto' }))

    expect(screen.getByRole('tab', { name: 'Mensajes' })).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByDisplayValue('Sumaste {puntos}')).toBeInTheDocument()
  })
})
