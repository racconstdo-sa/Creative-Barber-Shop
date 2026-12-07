import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/render'
import { OrdersTab } from './OrdersTab'
import { api } from '../../lib/api'
import type { AdminOrder } from '../../types'

const order = (id: number, status: AdminOrder['status'], extra: Partial<AdminOrder> = {}): AdminOrder =>
  ({
    id, code: `CB-P-${id}`, status, customer_name: `Cliente ${id}`, customer_phone: '5555 0000', total_cents: 5000, created_at: '2026-12-01T15:00:00Z',
    items: [{ name: 'Pomada', quantity: 2, unit_price_cents: 2500, line_total_cents: 5000 }], user_id: null, ...extra,
  }) as AdminOrder

const page = (data: AdminOrder[], current = 1, last = 1, total = data.length) => ({
  data, meta: { current_page: current, last_page: last, per_page: 20, total }, summary: { pending: 30, ready: 2, delivered: 5, cancelled: 1 },
})

beforeEach(() => {
  vi.spyOn(api, 'settings').mockResolvedValue({ data: {} } as never)
})

describe('Admin › Pedidos', () => {
  it('muestra pestañas por estado con sus cantidades y carga más pedidos dentro de la lista', async () => {
    const list = vi.spyOn(api.admin, 'orders').mockImplementation((async (params: { page?: number } = {}) =>
      (params.page ?? 1) === 1
        ? page(Array.from({ length: 20 }, (_, i) => order(i + 1, 'pending')), 1, 2, 30)
        : page(Array.from({ length: 10 }, (_, i) => order(i + 21, 'pending')), 2, 2, 30)) as never)

    renderApp(<OrdersTab />, '/admin')

    expect(await screen.findByText('Cliente 1')).toBeInTheDocument()
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ status: 'pending', page: 1 }))
    expect(screen.getByRole('tab', { name: /Por preparar\s*30/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: /Todos\s*38/ })).toBeInTheDocument()

    // El IntersectionObserver de prueba avisa enseguida: la segunda tanda llega sola.
    expect(await screen.findByText('Cliente 30')).toBeInTheDocument()
    expect(screen.getByText('30 de 30')).toBeInTheDocument()
    expect(screen.getByText('No hay más')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('tab', { name: /Listos/ }))
    await waitFor(() => expect(list).toHaveBeenCalledWith(expect.objectContaining({ status: 'ready', page: 1 })))
  })

  it('busca en el servidor mientras se escribe', async () => {
    const list = vi.spyOn(api.admin, 'orders').mockResolvedValue(page([order(1, 'pending')]) as never)
    renderApp(<OrdersTab />, '/admin')
    await screen.findByText('Cliente 1')

    await userEvent.type(screen.getByPlaceholderText(/Buscar por código/), 'marta')
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'marta', page: 1 })))
  })

  it('marcar listo desde la fila lo saca de "Por preparar" y ajusta los contadores', async () => {
    vi.spyOn(api.admin, 'orders').mockResolvedValue(page([order(1, 'pending'), order(2, 'pending')]) as never)
    const update = vi.spyOn(api.admin, 'updateOrderStatus').mockResolvedValue({ message: 'Estado del pedido actualizado.', order: order(1, 'ready') } as never)
    renderApp(<OrdersTab />, '/admin')

    const row = (await screen.findByText('Cliente 1')).closest('li')!
    await userEvent.click(within(row).getByRole('button', { name: 'Marcar listo' }))

    expect(update).toHaveBeenCalledWith(1, 'ready', undefined, undefined)
    await waitFor(() => expect(screen.queryByText('Cliente 1')).not.toBeInTheDocument())
    expect(screen.getByRole('tab', { name: /Por preparar\s*29/ })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Listos\s*3/ })).toBeInTheDocument()
  })

  it('entregar con tarjeta desde el detalle pide el n.º de autorización', async () => {
    window.localStorage.setItem('cbs.admin.orders', 'ready')
    vi.spyOn(api.admin, 'orders').mockResolvedValue(page([order(7, 'ready', { notes: 'Pasa a las 5' })]) as never)
    const update = vi.spyOn(api.admin, 'updateOrderStatus').mockResolvedValue({ message: 'ok', order: order(7, 'delivered', { payment_method: 'card', payment_reference: '998877' }) } as never)
    renderApp(<OrdersTab />, '/admin')

    await userEvent.click(await screen.findByRole('button', { name: 'Entregar' }))
    const dialog = screen.getByRole('dialog', { name: 'Cliente 7' })
    expect(within(dialog).getByText('Nota: Pasa a las 5')).toBeInTheDocument()

    await userEvent.selectOptions(within(dialog).getByLabelText('Medio de pago'), 'card')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Entregado y cobrado' }))
    expect(update).not.toHaveBeenCalled()

    await userEvent.type(within(dialog).getByLabelText('Número de autorización de la tarjeta'), '998877')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Entregado y cobrado' }))
    expect(update).toHaveBeenCalledWith(7, 'delivered', 'card', '998877')
    expect(await within(dialog).findByText(/Tarjeta · N.º 998877/)).toBeInTheDocument()
  })
})
