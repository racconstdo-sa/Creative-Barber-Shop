import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/render'
import { ReportsTab } from './ReportsTab'
import { api } from '../../lib/api'

const summary = {
  totals: { revenue_cents: 500000 },
  appointments: { total: 40, completed: 30, no_show: 2, revenue_cents: 400000, points_awarded: 1200 },
  orders: { total: 10, delivered: 8, revenue_cents: 100000 },
  by_barber: [{ barber_id: 3, barber_name: 'Diego', total: 20, completed: 15, no_show: 1, revenue_cents: 200000 }],
  by_service: [{ service_id: 1, service_name: 'Corte clásico', total: 25, completed: 20, revenue_cents: 250000 }],
  by_day: [{ date: '2026-12-01', total: 5, completed: 4, revenue_cents: 40000 }],
  inventory: null,
}

const iso = (d: Date) => d.toLocaleDateString('en-CA')

beforeEach(() => {
  vi.spyOn(api, 'settings').mockResolvedValue({ data: {} } as never)
  vi.spyOn(api.admin, 'clientsReport').mockReturnValue(new Promise(() => {}) as never)
})

describe('Admin › Reportes', () => {
  it('arranca en el mes en curso y recalcula solo al elegir otro período', async () => {
    const report = vi.spyOn(api.admin, 'reportSummary').mockResolvedValue(summary as never)
    vi.spyOn(api.admin, 'commissions').mockRejectedValue(new Error('sin permiso'))
    renderApp(<ReportsTab />, '/admin')

    const today = iso(new Date())
    await waitFor(() => expect(report).toHaveBeenCalledWith({ date_from: today.slice(0, 8) + '01', date_to: today }))
    expect(await screen.findByText('Citas completadas')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Este mes' })).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(screen.getByRole('button', { name: 'Hoy' }))
    await waitFor(() => expect(report).toHaveBeenLastCalledWith({ date_from: today, date_to: today }))
    expect(screen.queryByRole('button', { name: /Generar reporte/ })).not.toBeInTheDocument()
  })

  it('cada bloque va en su pestaña; Comisiones e Inventario solo si hay datos', async () => {
    vi.spyOn(api.admin, 'reportSummary').mockResolvedValue(summary as never)
    vi.spyOn(api.admin, 'commissions').mockRejectedValue(new Error('sin permiso'))
    renderApp(<ReportsTab />, '/admin')

    expect(await screen.findByRole('tab', { name: 'Por barbero' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByRole('tab', { name: 'Comisiones' })).not.toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Inventario' })).not.toBeInTheDocument()
    expect(screen.getByText('Diego')).toBeInTheDocument()
    expect(screen.queryByText('Corte clásico')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('tab', { name: 'Por servicio' }))
    expect(screen.getByText('Corte clásico')).toBeInTheDocument()
    expect(screen.queryByText('Diego')).not.toBeInTheDocument()
  })

  it('con permiso de caja muestra la pestaña Comisiones', async () => {
    vi.spyOn(api.admin, 'reportSummary').mockResolvedValue(summary as never)
    vi.spyOn(api.admin, 'commissions').mockResolvedValue({
      barbers: [{ barber_id: 3, barber_name: 'Diego', current_percent: 40, appointments: 10, services_cents: 100000, commission_cents: 40000, tips_cents: 5000, to_pay_cents: 45000, shop_share_cents: 60000 }],
      totals: { services_cents: 100000, commission_cents: 40000, tips_cents: 5000, to_pay_cents: 45000, shop_share_cents: 60000 },
    } as never)
    renderApp(<ReportsTab />, '/admin')

    await userEvent.click(await screen.findByRole('tab', { name: 'Comisiones' }))
    expect(screen.getByText('(40% hoy)')).toBeInTheDocument()
  })
})
