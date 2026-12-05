import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/render'
import { api, tokenStore } from '../../lib/api'
import { AdminSearch } from './AdminSearch'
import { Admin } from '../Admin'
import type { AdminSearchGroup, User } from '../../types'

const groups: AdminSearchGroup[] = [
  {
    type: 'clients', label: 'Clientes', tab: 'clients', has_more: true,
    items: [{ id: 4, title: 'Marta López', subtitle: 'marta@test · +502 5555 0004', badge: 'CB-M-1' }],
  },
  {
    type: 'orders', label: 'Pedidos', tab: 'orders', has_more: false,
    items: [{ id: 9, code: 'CN-P-123', title: 'Marta López', subtitle: 'CN-P-123 · Q120.00', badge: 'pending' }],
  },
]

beforeEach(() => {
  vi.spyOn(api, 'settings').mockResolvedValue({ data: {} } as never)
})
afterEach(() => {
  tokenStore.clear()
})

describe('buscador global del admin', () => {
  it('no busca con menos de 2 letras y muestra los resultados agrupados', async () => {
    const search = vi.spyOn(api.admin, 'search').mockResolvedValue({ query: 'mar', groups })
    renderApp(<AdminSearch onSelect={() => {}} />)
    const input = screen.getByRole('combobox')

    await userEvent.type(input, 'm')
    await new Promise((r) => setTimeout(r, 350))
    expect(search).not.toHaveBeenCalled()

    await userEvent.type(input, 'ar')
    const list = await screen.findByRole('listbox')
    expect(search).toHaveBeenCalledTimes(1)
    expect(search.mock.calls[0][0]).toBe('mar')
    expect(within(list).getByRole('group', { name: 'Clientes' })).toBeInTheDocument()
    expect(within(list).getByRole('group', { name: 'Pedidos' })).toBeInTheDocument()
    // Los estados se muestran en español.
    expect(within(list).getByText('Pendiente')).toBeInTheDocument()
    expect(within(list).getByRole('option', { name: /ver todos en clientes/i })).toBeInTheDocument()
  })

  it('con el teclado elige un resultado, y "Ver todos" pasa el texto buscado', async () => {
    vi.spyOn(api.admin, 'search').mockResolvedValue({ query: 'mar', groups })
    const onSelect = vi.fn()
    renderApp(<AdminSearch onSelect={onSelect} />)
    const input = screen.getByRole('combobox')

    await userEvent.type(input, 'mar')
    await screen.findByRole('listbox')
    // 0 = Marta (cliente), 1 = Ver todos en Clientes, 2 = pedido.
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(onSelect).toHaveBeenLastCalledWith(groups[1], groups[1].items[0], 'mar')

    await userEvent.click(input)
    await userEvent.click(await screen.findByRole('option', { name: /ver todos en clientes/i }))
    expect(onSelect).toHaveBeenLastCalledWith(groups[0], null, 'mar')
  })

  it('avisa cuando no hay coincidencias y Ctrl+K enfoca el buscador', async () => {
    vi.spyOn(api.admin, 'search').mockResolvedValue({ query: 'zzz', groups: [] })
    renderApp(<AdminSearch onSelect={() => {}} />)

    await userEvent.keyboard('{Control>}k{/Control}')
    expect(screen.getByRole('combobox')).toHaveFocus()

    await userEvent.keyboard('zzz')
    expect(await screen.findByText(/sin coincidencias/i)).toBeInTheDocument()
  })

  it('en el admin, elegir un pedido abre la pestaña Pedidos con su detalle', async () => {
    const recepcion = { id: 2, name: 'Recepción', email: 'r@test', role: 'receptionist', permissions: ['clients.view', 'orders.manage'] } as unknown as User
    tokenStore.set('token')
    vi.spyOn(api, 'me').mockResolvedValue({ user: recepcion, balance: 0 } as never)
    vi.spyOn(api.admin, 'clients').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } } as never)
    // Solo importa que pida la ficha correcta: la respuesta queda pendiente.
    const client = vi.spyOn(api.admin, 'client').mockReturnValue(new Promise(() => {}) as never)
    const orders = vi.spyOn(api.admin, 'orders').mockResolvedValue({
      data: [
        { id: 9, code: 'CN-P-123', customer_name: 'Marta López', customer_phone: '', total_cents: 12000, status: 'pending', items: [] },
      ],
      meta: { current_page: 1, last_page: 1, per_page: 20, total: 1 },
      summary: { pending: 1 },
    } as never)
    vi.spyOn(api.admin, 'search').mockResolvedValue({ query: 'mar', groups })

    renderApp(<Admin />, '/admin')
    await userEvent.type(await screen.findByRole('combobox'), 'mar')
    await userEvent.click(await screen.findByRole('option', { name: /CN-P-123/ }))

    // Lo busca por código en "Todos" (puede estar en cualquier estado) y abre su detalle.
    await waitFor(() => expect(orders).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'CN-P-123', status: undefined })))
    const dialog = await screen.findByRole('dialog', { name: 'Marta López' })
    expect(within(dialog).getByText(/CN-P-123/)).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // Y elegir el cliente abre su ficha.
    await userEvent.type(screen.getByRole('combobox'), '{Control>}a{/Control}mar')
    await userEvent.click(await screen.findByRole('option', { name: /marta@test/ }))
    await waitFor(() => expect(client).toHaveBeenCalledWith(4))
  })
})
