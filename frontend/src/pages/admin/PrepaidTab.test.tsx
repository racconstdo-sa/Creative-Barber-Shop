import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/render'
import { PrepaidTab } from './PrepaidTab'
import { api } from '../../lib/api'

const pkg = { id: 1, name: '4 cortes', description: null, service_id: null, service_name: null, sessions: 4, price_cents: 28000, validity_days: 90, is_active: true }
const sold = [
  { id: 1, code: 'CB-K-1', name: '4 cortes', remaining: 3, sessions_total: 4, expires_at: null, usable: true, client: { id: 1, name: 'Marta López', email: 'marta@test' }, price_paid_cents: 28000 },
  { id: 2, code: 'CB-K-2', name: '4 cortes', remaining: 0, sessions_total: 4, expires_at: null, usable: false, client: { id: 2, name: 'Luis Pérez', email: 'luis@test' }, price_paid_cents: 28000 },
]

beforeEach(() => {
  vi.spyOn(api, 'settings').mockResolvedValue({ data: {} } as never)
  vi.spyOn(api.admin, 'services').mockResolvedValue({ data: [] } as never)
  vi.spyOn(api.admin, 'customerPackages').mockResolvedValue({ data: sold } as never)
  vi.spyOn(api.admin, 'giftCards').mockResolvedValue({ data: [{ code: 'CB-G-AAA', initial_cents: 10000, balance_cents: 5000, recipient_name: 'Ana', purchaser_name: 'Hugo', expires_at: null }] } as never)
})

describe('Admin › Paquetes y regalos', () => {
  it('pestañas con cantidades y búsqueda en los paquetes vendidos', async () => {
    vi.spyOn(api.admin, 'packages').mockResolvedValue({ data: [pkg] } as never)
    renderApp(<PrepaidTab />, '/admin')

    expect(await screen.findByText('Marta López')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Paquetes vendidos\s*2/ })).toHaveAttribute('aria-selected', 'true')
    await userEvent.type(screen.getByPlaceholderText(/Buscar por cliente/), 'luis')
    expect(screen.queryByText('Marta López')).not.toBeInTheDocument()
    expect(screen.getByText('Luis Pérez')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('tab', { name: /Tarjetas de regalo/ }))
    expect(screen.getByText('CB-G-AAA')).toBeInTheDocument()
  })

  it('sin permiso de catálogo no aparece "Paquetes que ofrecés"', async () => {
    vi.spyOn(api.admin, 'packages').mockRejectedValue(new Error('403'))
    vi.spyOn(api.admin, 'packagesForSale').mockResolvedValue({ data: [pkg] } as never)
    renderApp(<PrepaidTab />, '/admin')

    await screen.findByText('Marta López')
    expect(screen.queryByRole('tab', { name: /Paquetes que ofrecés/ })).not.toBeInTheDocument()
  })

  it('vende un paquete desde la ventana', async () => {
    vi.spyOn(api.admin, 'packages').mockResolvedValue({ data: [pkg] } as never)
    const sell = vi.spyOn(api.admin, 'sellPackage').mockResolvedValue({ message: 'Paquete vendido.' } as never)
    renderApp(<PrepaidTab />, '/admin')

    await userEvent.click(await screen.findByRole('button', { name: /Vender paquete/ }))
    const dialog = screen.getByRole('dialog', { name: 'Vender un paquete' })
    await userEvent.selectOptions(within(dialog).getByLabelText('Paquete'), '1')
    await userEvent.type(within(dialog).getByLabelText('Correo del cliente'), 'marta@test')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Vender' }))

    expect(sell).toHaveBeenCalledWith({ package_id: 1, client_email: 'marta@test', payment_method: 'cash' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})
