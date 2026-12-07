import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/render'
import { AppointmentsTab } from './AppointmentsTab'
import { api } from '../../lib/api'
import type { AdminAppointment } from '../../types'

const today = new Date().toLocaleDateString('en-CA')

const appt = (id: number, extra: Partial<AdminAppointment> = {}): AdminAppointment =>
  ({
    id, code: `CB-${id}`, status: 'confirmed', customer_name: `Cliente ${id}`, customer_phone: '5555 0000', customer_email: null,
    date: today, start_time: '10:00:00', end_time: '10:45:00', price_cents: 8000, points_expected: 80, points_awarded: 0,
    service_id: 1, barber_id: 3, service: { id: 1, name: 'Corte clásico' }, barber: { id: 3, name: 'Diego' }, user: null, notes: null,
    customer_no_shows: 0, auto_closed: false, paid_at: null, ...extra,
  }) as AdminAppointment

const filters = {
  barbers: [{ id: 3, name: 'Diego', slug: 'diego', is_active: true }],
  services: [{ id: 1, name: 'Corte clásico', slug: 'corte', is_active: true }],
  statuses: ['pending', 'confirmed', 'completed', 'cancelled', 'no_show'],
}

const page = (data: AdminAppointment[], current = 1, last = 1, total = data.length) => ({
  data, meta: { current_page: current, last_page: last, per_page: 20, total }, filters,
})

beforeEach(() => {
  vi.spyOn(api, 'settings').mockResolvedValue({ data: {} } as never)
})

describe('Admin › Citas', () => {
  it('lista con scroll propio, carga más y filtra sin botón "Filtrar"', async () => {
    const list = vi.spyOn(api.admin, 'appointments').mockImplementation((async (params: { page?: number } = {}) =>
      (params.page ?? 1) === 1
        ? page(Array.from({ length: 20 }, (_, i) => appt(i + 1)), 1, 2, 26)
        : page(Array.from({ length: 6 }, (_, i) => appt(i + 21)), 2, 2, 26)) as never)

    renderApp(<AppointmentsTab />, '/admin')

    expect(await screen.findByText('Cliente 1')).toBeInTheDocument()
    expect(await screen.findByText('Cliente 26')).toBeInTheDocument()
    expect(screen.getByText('26 de 26')).toBeInTheDocument()

    await userEvent.type(screen.getByPlaceholderText(/Buscar por código/), 'marta')
    await waitFor(() => expect(list).toHaveBeenCalledWith(expect.objectContaining({ q: 'marta', page: 1 })))

    await userEvent.click(screen.getByRole('button', { name: /Filtros/ }))
    await userEvent.selectOptions(screen.getByLabelText('Estado'), 'no_show')
    await waitFor(() => expect(list).toHaveBeenCalledWith(expect.objectContaining({ q: 'marta', status: 'no_show', page: 1 })))
  })

  it('"Completada" desde la fila actualiza la cita en su lugar', async () => {
    vi.spyOn(api.admin, 'appointments').mockResolvedValue(page([appt(1), appt(2)]) as never)
    const update = vi.spyOn(api.admin, 'updateAppointment').mockResolvedValue({ message: 'Cita actualizada.', appointment: appt(1, { status: 'completed' }), points_awarded: 80 } as never)
    renderApp(<AppointmentsTab />, '/admin')

    const row = (await screen.findByText('Cliente 1')).closest('li')!
    await userEvent.click(within(row).getByRole('button', { name: 'Completada' }))

    expect(update).toHaveBeenCalledWith(1, { status: 'completed' })
    expect(await within(row).findByText('Sin cobrar')).toBeInTheDocument()
    expect(within(row).queryByRole('button', { name: 'Completada' })).not.toBeInTheDocument()
  })

  it('reprograma desde la ventana de la cita', async () => {
    vi.spyOn(api.admin, 'appointments').mockResolvedValue(page([appt(1)]) as never)
    const slots = vi.spyOn(api, 'availability').mockResolvedValue({ slots: ['11:00', '12:30'] } as never)
    const update = vi.spyOn(api.admin, 'updateAppointment').mockResolvedValue({ message: 'Cita reprogramada.', appointment: appt(1, { start_time: '12:30:00' }), points_awarded: 0 } as never)
    renderApp(<AppointmentsTab />, '/admin')

    await userEvent.click(await screen.findByText('Cliente 1'))
    const dialog = screen.getByRole('dialog', { name: 'Cliente 1' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reprogramar' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Ver horarios' }))
    expect(slots).toHaveBeenCalledWith('diego', 1, today)

    await userEvent.click(await within(dialog).findByRole('button', { name: '12:30' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar reprogramación' }))
    expect(update).toHaveBeenCalledWith(1, expect.objectContaining({ barber_id: 3, service_id: 1, date: today, start_time: '12:30' }))
    await waitFor(() => expect(within(dialog).queryByRole('button', { name: 'Guardar reprogramación' })).not.toBeInTheDocument())
  })

  it('la agenda pide todas las páginas del período y abre la cita al tocarla', async () => {
    window.localStorage.setItem('cbs.admin.appointments', 'agenda')
    const list = vi.spyOn(api.admin, 'appointments').mockImplementation((async (params: { page?: number; date_from?: string } = {}) => {
      if (!params.date_from) return page([appt(1)])
      return (params.page ?? 1) === 1 ? page([appt(10, { customer_name: 'Primera página' })], 1, 2, 2) : page([appt(11, { customer_name: 'Segunda página' })], 2, 2, 2)
    }) as never)
    renderApp(<AppointmentsTab />, '/admin')

    expect(await screen.findByText('Segunda página')).toBeInTheDocument()
    expect(screen.getByText('Primera página')).toBeInTheDocument()
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ date_from: today, date_to: today, page: 2 }))

    await userEvent.click(screen.getByText('Segunda página'))
    expect(screen.getByRole('dialog', { name: 'Segunda página' })).toBeInTheDocument()
  })
})
