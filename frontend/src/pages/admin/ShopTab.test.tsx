import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/render'
import { ShopTab } from './ShopTab'
import { api } from '../../lib/api'
import type { AdminProduct } from '../../types'

const product = (id: number, extra: Partial<AdminProduct> = {}): AdminProduct =>
  ({
    id, name: `Producto ${id}`, sku: `SKU-${id}`, description: '', price_cents: 10000, cost_cents: 5000, margin_cents: 5000, image_url: '',
    category: 'cabello', supplier: null, stock: 10, reorder_point: 2, sort: id, is_active: true, availability: 'available',
    low_stock: false, price_alert: false, ...extra,
  }) as AdminProduct

const shop = { enabled: true, available: true, visible_products: 3 }

beforeEach(() => {
  vi.spyOn(api, 'settings').mockResolvedValue({ data: {} } as never)
})

describe('Admin › Tienda', () => {
  it('muestra productos con búsqueda y filtro, y edita en una ventana', async () => {
    vi.spyOn(api.admin, 'products').mockResolvedValue({
      data: [product(1, { name: 'Pomada mate' }), product(2, { name: 'Cera brillante', availability: 'sold_out', stock: 0 }), product(3, { name: 'Peine', availability: 'archived' })],
      shop,
    } as never)
    renderApp(<ShopTab />, '/admin')

    expect(await screen.findByText('Pomada mate')).toBeInTheDocument()
    // "Todos" no incluye los archivados.
    expect(screen.queryByText('Peine')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Todos\s*2/ })).toHaveAttribute('aria-pressed', 'true')

    await userEvent.type(screen.getByPlaceholderText(/Buscar por nombre, SKU/), 'cera')
    expect(screen.queryByText('Pomada mate')).not.toBeInTheDocument()
    expect(screen.getByText('Cera brillante')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Editar/ }))
    const dialog = screen.getByRole('dialog', { name: 'Cera brillante' })
    expect(within(dialog).getByLabelText('Nombre')).toHaveValue('Cera brillante')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('marca la pestaña Productos cuando hay alertas de precio y la alerta abre el producto', async () => {
    vi.spyOn(api.admin, 'products').mockResolvedValue({ data: [product(1, { name: 'Gel', price_alert: true, cost_cents: 12000 })], shop } as never)
    renderApp(<ShopTab />, '/admin')

    expect(await screen.findByText(/Alerta de precio: 1 producto/)).toBeInTheDocument()
    expect(within(screen.getByRole('tab', { name: /Productos/ })).getByLabelText('con alertas')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Modificar precio/ }))
    expect(screen.getByRole('dialog', { name: 'Gel' })).toBeInTheDocument()
  })

  it('compras: lista con carga continua y el registro se abre en una ventana', async () => {
    window.localStorage.setItem('cbs.admin.shop', 'purchases')
    vi.spyOn(api.admin, 'products').mockResolvedValue({ data: [product(1)], shop } as never)
    const purchase = (id: number) => ({ id, purchased_at: '2026-12-01', document_number: `F-${id}`, supplier: 'Proveedor', items: [{ id, product_id: 1, product_name: 'Producto 1', quantity: 2 }], units: 2, total_cost_cents: 10000, has_document: false })
    const list = vi.spyOn(api.admin, 'purchases').mockImplementation((async (params: { page?: number } = {}) => ({
      data: (params.page ?? 1) === 1 ? Array.from({ length: 20 }, (_, i) => purchase(i + 1)) : [purchase(21)],
      meta: { current_page: params.page ?? 1, last_page: 2, total: 21 },
      summary: { purchases: 21, units: 42, total_cost_cents: 210000 },
    })) as never)
    renderApp(<ShopTab />, '/admin')

    expect(await screen.findByText('F-1')).toBeInTheDocument()
    expect(await screen.findByText('F-21')).toBeInTheDocument()
    expect(screen.getByText('21 de 21')).toBeInTheDocument()
    expect(screen.getByText(/Período:/)).toBeInTheDocument()

    await userEvent.type(screen.getByPlaceholderText('Documento o proveedor'), 'F-2')
    await waitFor(() => expect(list).toHaveBeenCalledWith(expect.objectContaining({ q: 'F-2', page: 1 })))

    await userEvent.click(screen.getByRole('button', { name: /Registrar compra/ }))
    const dialog = screen.getByRole('dialog', { name: 'Registrar compra' })
    expect(within(dialog).getByLabelText('No. de documento (factura)')).toBeInTheDocument()
  })
})
