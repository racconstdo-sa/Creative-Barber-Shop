import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/render'
import { NotificationsTab } from './NotificationsTab'
import { api, ApiError } from '../../lib/api'
import type { AdminNotificationLog } from '../../types'

const log = (id: number, extra: Partial<AdminNotificationLog> = {}): AdminNotificationLog =>
  ({ id, type: 'appointment.reminder', channel: 'whatsapp', recipient: `+502 5555 ${id}`, subject: `Aviso ${id}`, body: 'Mañana a las 10', status: 'sent', meta: null, created_at: '2026-12-01T15:00:00Z', ...extra }) as AdminNotificationLog

const page = (data: AdminNotificationLog[], current = 1, last = 1, total = data.length) => ({
  data, meta: { current_page: current, last_page: last, per_page: 25, total }, summary: { all: 30, sent: 26, failed: 3, logged: 1 },
})

beforeEach(() => {
  vi.spyOn(api, 'settings').mockResolvedValue({ data: {} } as never)
})

describe('Admin › Notificaciones', () => {
  it('el registro carga más, filtra por estado y marca la pestaña si hay fallidos', async () => {
    const list = vi.spyOn(api.admin, 'notificationLogs').mockImplementation((async (params: { page?: number } = {}) =>
      (params.page ?? 1) === 1
        ? page(Array.from({ length: 25 }, (_, i) => log(i + 1)), 1, 2, 30)
        : page(Array.from({ length: 5 }, (_, i) => log(i + 26)), 2, 2, 30)) as never)
    renderApp(<NotificationsTab />, '/admin')

    expect(await screen.findByText('Aviso 1')).toBeInTheDocument()
    expect(await screen.findByText('Aviso 30')).toBeInTheDocument()
    expect(within(screen.getByRole('tab', { name: /Registro/ })).getByLabelText('con alertas')).toBeInTheDocument()
    expect(screen.getByText(/Hay 4 sin enviar/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Fallaron\s*3/ }))
    await waitFor(() => expect(list).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed', page: 1 })))
  })

  it('reintentar un envío fallido actualiza la fila y los contadores', async () => {
    vi.spyOn(api.admin, 'notificationLogs').mockResolvedValue(page([log(1, { status: 'failed', meta: { error: 'Número inválido' } })]) as never)
    const send = vi.spyOn(api.admin, 'sendNotification').mockResolvedValue({ message: 'Notificación enviada.', data: log(1, { status: 'sent' }) } as never)
    renderApp(<NotificationsTab />, '/admin')

    const row = (await screen.findByText('Aviso 1')).closest('li')!
    expect(within(row).getByText('Número inválido')).toBeInTheDocument()
    await userEvent.click(within(row).getByRole('button', { name: 'Reintentar' }))

    expect(send).toHaveBeenCalledWith(1)
    expect(await within(row).findByText('Enviado')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Fallaron\s*2/ })).toBeInTheDocument()
  })

  it('sin permiso de configuración solo está el registro', async () => {
    vi.spyOn(api.admin, 'notificationLogs').mockResolvedValue(page([]) as never)
    renderApp(<NotificationsTab />, '/admin')

    expect(await screen.findByRole('tab', { name: /Registro/ })).toBeInTheDocument()
    for (const name of ['Reglas', 'Mensajes', 'WhatsApp']) expect(screen.queryByRole('tab', { name })).not.toBeInTheDocument()
  })

  it('WhatsApp y Mensajes van en sus pestañas y avisan si el servidor niega el permiso', async () => {
    localStorage.clear()
    vi.spyOn(api.admin, 'notificationLogs').mockResolvedValue(page([]) as never)
    vi.spyOn(api.admin, 'whatsappStatus').mockRejectedValue(new ApiError('Prohibido', 403))
    renderApp(<NotificationsTab canConfigure />, '/admin')

    await userEvent.click(screen.getByRole('tab', { name: 'WhatsApp' }))
    expect(await screen.findByText('Tu usuario no tiene permiso para configurar WhatsApp.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Enviar pendientes' })).not.toBeInTheDocument()
  })
})
