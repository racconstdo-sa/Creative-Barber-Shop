import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../test/render'
import { api } from '../lib/api'
import { CartDrawer } from '../components/CartDrawer'
import type { Product } from '../types'
import { Shop } from './Shop'

const pomada: Product = {
  id: 1, slug: 'pomada', name: 'Pomada mate', description: 'Fijación media, acabado sin brillo.', price_cents: 12000,
  image_url: '/p.jpg', category: 'cuidado', stock: 3,
}
const gorra: Product = { ...pomada, id: 2, slug: 'gorra', name: 'Gorra', description: 'Bordada.', category: 'merch', stock: 20 }
const peine: Product = { ...pomada, id: 3, slug: 'peine', name: 'Peine', description: '', category: 'Accesorios', stock: 1 }

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(api, 'settings').mockResolvedValue({ data: {} } as never)
  vi.spyOn(api, 'products').mockResolvedValue({ data: [pomada, gorra, peine], shop_enabled: true })
})

const renderShop = () =>
  renderApp(
    <>
      <Shop />
      <CartDrawer />
    </>,
    '/tienda',
  )

describe('tienda', () => {
  it('arma los filtros con las categorías cargadas y filtra', async () => {
    renderShop()
    await screen.findByRole('heading', { name: 'Pomada mate' })

    const group = screen.getByRole('group', { name: /filtrar por categoría/i })
    const names = within(group).getAllByRole('button').map((button) => button.textContent)
    expect(names).toEqual(['Todo', 'Cuidado', 'Merch', 'Accesorios'])
    expect(screen.getByText('3 productos')).toBeInTheDocument()

    await userEvent.click(within(group).getByRole('button', { name: 'Merch' }))
    expect(within(group).getByRole('button', { name: 'Merch' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('heading', { name: 'Gorra' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Pomada mate' })).not.toBeInTheDocument()
    expect(screen.getByText('1 producto')).toBeInTheDocument()
  })

  it('avisa stock bajo solo cuando quedan pocas unidades', async () => {
    renderShop()
    await screen.findByRole('heading', { name: 'Pomada mate' })

    expect(screen.getByText('Quedan 3')).toBeInTheDocument()
    expect(screen.getByText('Queda 1')).toBeInTheDocument()
    expect(screen.queryByText('Quedan 20')).not.toBeInTheDocument()
  })

  it('explica retiro y pago aunque el admin no haya cargado pasos', async () => {
    renderShop()
    await screen.findByRole('heading', { name: 'Pomada mate' })

    expect(screen.getByText('Retirá y pagá')).toBeInTheDocument()
    expect(screen.getByText(/pagás al retirar/i)).toBeInTheDocument()
  })

  it('abre el detalle del producto y agrega desde ahí', async () => {
    renderShop()
    await userEvent.click(await screen.findByRole('button', { name: /ver detalles de pomada mate/i }))

    const detail = screen.getByRole('dialog', { name: 'Pomada mate' })
    expect(within(detail).getByText('Fijación media, acabado sin brillo.')).toBeInTheDocument()
    expect(within(detail).getByText('Cuidado')).toBeInTheDocument()
    expect(within(detail).getByText('Quedan 3')).toBeInTheDocument()
    expect(within(detail).getByRole('button', { name: /cerrar detalle/i })).toHaveFocus()

    await userEvent.click(within(detail).getByRole('button', { name: /^agregar al carrito$/i }))

    expect(screen.queryByRole('dialog', { name: 'Pomada mate' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: /1 producto/i })).toBeInTheDocument()
  })

  it('el detalle se cierra con Escape', async () => {
    renderShop()
    await userEvent.click(await screen.findByRole('button', { name: /ver detalles de gorra/i }))
    expect(screen.getByRole('dialog', { name: 'Gorra' })).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Gorra' })).not.toBeInTheDocument()
  })
})
