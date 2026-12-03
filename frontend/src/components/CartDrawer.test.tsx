import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../test/render'
import { api } from '../lib/api'
import { CartDrawer } from './CartDrawer'
import { ProductCard } from './ProductCard'
import type { Product } from '../types'

const pomada: Product = {
  id: 1, slug: 'pomada', name: 'Pomada mate', description: 'Fijación media', price_cents: 12000,
  image_url: '/p.jpg', category: 'cuidado', stock: 2,
}
const gorra: Product = { ...pomada, id: 2, slug: 'gorra', name: 'Gorra', price_cents: 15000, stock: 0 }

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(api, 'settings').mockResolvedValue({ data: {} } as never)
})

const renderShop = (...products: Product[]) =>
  renderApp(
    <>
      {products.map((product) => <ProductCard key={product.id} product={product} />)}
      <CartDrawer />
    </>,
    '/tienda',
  )

describe('carrito lateral', () => {
  it('está cerrado al inicio y se abre al agregar un producto', async () => {
    renderShop(pomada)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /^agregar al carrito$/i }))

    const drawer = screen.getByRole('dialog', { name: /1 producto/i })
    expect(within(drawer).getByText('Pomada mate')).toBeInTheDocument()
    expect(within(drawer).getByText('Subtotal')).toBeInTheDocument()
    expect(within(drawer).getByRole('link', { name: /finalizar pedido/i })).toHaveAttribute('href', '/carrito')
  })

  it('el botón rápido de la foto también agrega', async () => {
    renderShop(pomada)
    await userEvent.click(screen.getByRole('button', { name: /agregar pomada mate al carrito/i }))
    expect(screen.getByRole('dialog', { name: /1 producto/i })).toBeInTheDocument()
  })

  it('cambia cantidades sin pasarse del stock y se vacía al llegar a cero', async () => {
    renderShop(pomada)
    await userEvent.click(screen.getByRole('button', { name: /^agregar al carrito$/i }))
    const drawer = screen.getByRole('dialog')

    await userEvent.click(within(drawer).getByRole('button', { name: /agregar uno de pomada mate/i }))
    expect(within(drawer).getByRole('heading', { name: /2 productos/i })).toBeInTheDocument()
    expect(within(drawer).getByRole('button', { name: /agregar uno de pomada mate/i })).toBeDisabled()
    expect(within(drawer).getByText(/máximo disponible/i)).toBeInTheDocument()
    // La tarjeta tampoco deja agregar más de lo que hay.
    expect(screen.getByRole('button', { name: /^máximo disponible/i, hidden: true })).toBeDisabled()

    await userEvent.click(within(drawer).getByRole('button', { name: /quitar uno de pomada mate/i }))
    await userEvent.click(within(drawer).getByRole('button', { name: /quitar uno de pomada mate/i }))
    expect(within(drawer).getByText(/tu carrito está vacío/i)).toBeInTheDocument()
  })

  it('se cierra con Escape, con el fondo y con "Seguir comprando"', async () => {
    renderShop({ ...pomada, stock: 10 })
    const add = screen.getByRole('button', { name: /^agregar al carrito$/i })

    await userEvent.click(add)
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /agregar otro/i }))
    await userEvent.click(screen.getByTestId('cart-overlay'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /agregar otro/i }))
    await userEvent.click(screen.getByRole('button', { name: /seguir comprando/i }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('un producto agotado no se puede agregar', () => {
    renderShop(gorra)
    expect(screen.getByRole('button', { name: /sin existencias/i })).toBeDisabled()
    expect(screen.queryByRole('button', { name: /agregar gorra al carrito/i })).not.toBeInTheDocument()
  })
})
