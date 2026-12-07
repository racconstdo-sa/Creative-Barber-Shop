// Resumen, Caja, Clientes, Bitácora, Cupones y Servicios: listas con scroll propio, ventanas y filtros.
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/render'
import { api } from '../../lib/api'
import { DashboardTab } from './DashboardTab'
import { CashTab } from './CashTab'
import { ClientsTab } from './ClientsTab'
import { AuditTab } from './AuditTab'
import { CouponsTab } from './CouponsTab'
import { ServicesTab } from './ServicesTab'

beforeEach(() => {
  vi.spyOn(api, 'settings').mockResolvedValue({ data: {} } as never)
  vi.spyOn(api.admin, 'barbers').mockResolvedValue({ data: [] } as never)
})

describe('Admin › Resumen', () => {
  it('las listas de alertas y citas van en recuadros con scroll propio', async () => {
    vi.spyOn(api.admin, 'dashboard').mockResolvedValue({
      date: '2026-12-04', week: { start: '2026-11-30', end: '2026-12-06' },
      kpis: {
        appointments_today: { total: 5, confirmed: 3, pending: 1, completed: 1, no_show: 0, cancelled: 0 }, revenue_today_cents: 8000,
        orders: { pending: 2, ready: 1 }, points_awarded_today: 80, points_awarded_week: 300, points_redeemed_week: 0, clients: 40, redemptions_pending: 0,
        appointments_week: { total: 30, completed: 20, no_show: 1 }, revenue_week_cents: 200000,
      },
      alerts: { low_stock_threshold: 5, low_stock: [{ id: 1, name: 'Pomada', stock: 2 }], price_alerts: [], pending_orders: [{ code: 'CB-P-1', customer_name: 'Marta', status: 'pending', total_cents: 5000 }] },
      today: { upcoming: [{ id: 1, code: 'CB-1', start_time: '10:00', customer_name: 'Luis', status: 'confirmed', service: { name: 'Corte' }, barber: { name: 'Diego' } }], recent_checkins: [] },
    } as never)
    renderApp(<DashboardTab />, '/admin')

    expect(await screen.findByText('Citas hoy')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Productos con stock bajo' })).getByText('Pomada')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Pedidos por atender' })).getByText('Marta')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Próximas citas de hoy' })).getByText('Luis')).toBeInTheDocument()
  })
})

describe('Admin › Caja', () => {
  it('cobra un turno desde la ventana de cobro', async () => {
    const cash = {
      methods: { cash: { label: 'Efectivo', total_cents: 0, services_cents: 0, tips_cents: 0 } },
      totals: { total_cents: 0, expected_cash_cents: 0, paid_appointments: 0, unpaid_appointments: 1 },
      barbers: [], orders: [], redemptions: [], closings: [],
      unpaid: [{ id: 7, code: 'CB-7', customer_name: 'Marta López', start_time: '10:00', barber_name: 'Diego', service_name: 'Corte', price_cents: 8000 }],
    }
    vi.spyOn(api.admin, 'cash').mockResolvedValue(cash as never)
    const pay = vi.spyOn(api.admin, 'payAppointment').mockResolvedValue({ message: 'Cobro registrado.' } as never)
    renderApp(<CashTab />, '/admin')

    const list = await screen.findByRole('region', { name: 'Turnos sin cobrar' })
    await userEvent.click(within(list).getByRole('button', { name: 'Cobrar' }))
    const dialog = screen.getByRole('dialog', { name: 'Marta López' })

    await userEvent.selectOptions(within(dialog).getByLabelText('Medio'), 'card')
    const cobrar = within(dialog).getByRole('button', { name: 'Cobrar' })
    expect(cobrar).toBeDisabled()
    await userEvent.type(within(dialog).getByLabelText(/N.º de autorización/), 'ab12')
    await userEvent.type(within(dialog).getByLabelText('Propina (Q)'), '10')
    await userEvent.click(cobrar)

    expect(pay).toHaveBeenCalledWith(7, expect.objectContaining({ payment_method: 'card', paid_cents: 8000, tip_cents: 1000, payment_reference: 'AB12' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})

describe('Admin › Clientes', () => {
  it('busca al escribir, carga más y abre la ficha en una ventana', async () => {
    const client = (id: number) => ({ id, name: `Cliente ${id}`, email: `c${id}@test`, phone: null, points_balance: 10, appointments_count: 2, orders_count: 0, no_show_count: 0 })
    const list = vi.spyOn(api.admin, 'clients').mockImplementation((async (params: { page?: number } = {}) => ({
      data: (params.page ?? 1) === 1 ? Array.from({ length: 30 }, (_, i) => client(i + 1)) : [client(31)],
      meta: { current_page: params.page ?? 1, last_page: 2, per_page: 30, total: 31 },
    })) as never)
    vi.spyOn(api.admin, 'client').mockResolvedValue({
      client: { id: 31, name: 'Cliente 31', email: 'c31@test', phone: null, points_balance: 10 },
      stats: { appointments: 2, completed_appointments: 1, total_spent_cents: 8000, last_visit: '2026-11-30', no_shows: 0, no_show_blocked: false },
      appointments: [], orders: [], transactions: [{ id: 1, reason: 'Corte', points: 80 }],
    } as never)
    renderApp(<ClientsTab />, '/admin')

    await userEvent.click(await screen.findByText('Cliente 31'))
    const dialog = await screen.findByRole('dialog', { name: 'Cliente 31' })
    expect(await within(dialog).findByText('+80')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')

    await userEvent.type(screen.getByPlaceholderText(/Buscar por nombre/), 'marta')
    await waitFor(() => expect(list).toHaveBeenCalledWith(expect.objectContaining({ q: 'marta', page: 1 })))
  })
})

describe('Admin › Bitácora', () => {
  it('los filtros se aplican solos y la lista carga más', async () => {
    const event = (id: number) => ({ id, action: 'service.updated', entity_type: 'service', entity_id: id, entity_label: `Servicio ${id}`, user: null, created_at: '2026-12-01T10:00:00Z', ip: null, before: null, after: null, meta: null })
    const list = vi.spyOn(api.admin, 'auditLogs').mockImplementation((async (params: { page?: number } = {}) => ({
      data: (params.page ?? 1) === 1 ? Array.from({ length: 30 }, (_, i) => event(i + 1)) : [event(31)],
      meta: { current_page: params.page ?? 1, last_page: 2, per_page: 30, total: 31 },
    })) as never)
    renderApp(<AuditTab />, '/admin')

    expect(await screen.findByText('Servicio 31')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Filtros/ }))
    await userEvent.selectOptions(screen.getByLabelText('Entidad'), 'order')
    await waitFor(() => expect(list).toHaveBeenCalledWith(expect.objectContaining({ entity_type: 'order', page: 1 })))
    expect(screen.queryByRole('button', { name: 'Filtrar' })).not.toBeInTheDocument()
  })
})

describe('Admin › Cupones', () => {
  it('filtra activos, edita en una ventana y desactivar pide confirmación', async () => {
    const coupon = (id: number, is_active: boolean) => ({ id, code: `PROMO${id}`, name: `Promo ${id}`, type: 'percent', value: 10, min_total_cents: 0, max_uses: null, used_count: 0, starts_at: null, ends_at: null, is_active })
    vi.spyOn(api.admin, 'coupons').mockResolvedValue({ data: [coupon(1, true), coupon(2, false)] } as never)
    const del = vi.spyOn(api.admin, 'deleteCoupon').mockResolvedValue({} as never)
    vi.spyOn(window, 'confirm').mockReturnValueOnce(false)
    renderApp(<CouponsTab />, '/admin')

    expect(await screen.findByText('PROMO1')).toBeInTheDocument()
    expect(screen.queryByText('PROMO2')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Desactivar' }))
    expect(del).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Editar' }))
    expect(within(screen.getByRole('dialog', { name: 'PROMO1' })).getByLabelText('Código')).toHaveValue('PROMO1')
  })
})

describe('Admin › Servicios', () => {
  it('servicios y categorías en pestañas; el servicio se edita en una ventana', async () => {
    vi.spyOn(api.admin, 'services').mockResolvedValue({ data: [{ id: 1, name: 'Corte clásico', description: '', duration_min: 45, price_cents: 8000, category_id: null, category: null, is_featured: false, is_active: true, sort: 1 }] } as never)
    vi.spyOn(api.admin, 'serviceCategories').mockResolvedValue({ data: [{ id: 3, name: 'Cortes', description: null, sort: 1, is_active: true, services_count: 1 }] } as never)
    const archive = vi.spyOn(api.admin, 'deleteService').mockResolvedValue({ message: 'ok' } as never)
    vi.spyOn(window, 'confirm').mockReturnValueOnce(false)
    renderApp(<ServicesTab />, '/admin')

    expect(await screen.findByText('Corte clásico')).toBeInTheDocument()
    expect(screen.queryByText('Cortes')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Archivar/ }))
    expect(archive).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: /Editar/ }))
    expect(within(screen.getByRole('dialog', { name: 'Corte clásico' })).getByLabelText('Nombre')).toHaveValue('Corte clásico')
    await userEvent.keyboard('{Escape}')

    await userEvent.click(screen.getByRole('tab', { name: /Categorías/ }))
    expect(screen.getByText('Cortes')).toBeInTheDocument()
  })
})
