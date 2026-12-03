import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { CartProvider, useCart } from './CartContext'
import type { Product } from '../types'

const product = (id: number, price: number, stock = 5) =>
  ({ id, slug: `p${id}`, name: `Producto ${id}`, price_cents: price, stock, category: 'merch', image_url: '', description: '' }) as unknown as Product

const wrapper = ({ children }: { children: ReactNode }) => <CartProvider>{children}</CartProvider>

describe('carrito', () => {
  it('suma cantidades sin pasarse del stock y calcula el total', () => {
    const { result } = renderHook(() => useCart(), { wrapper })

    act(() => result.current.add(product(1, 10000, 3), 2))
    act(() => result.current.add(product(1, 10000, 3), 5))
    act(() => result.current.add(product(2, 2500)))

    expect(result.current.lines.find((l) => l.product.id === 1)?.quantity).toBe(3)
    expect(result.current.count).toBe(4)
    expect(result.current.totalCents).toBe(32500)
  })

  it('un producto nuevo tampoco supera el stock, y uno agotado no entra', () => {
    const { result } = renderHook(() => useCart(), { wrapper })

    act(() => result.current.add(product(3, 1000, 2), 5))
    act(() => result.current.add(product(4, 1000, 0)))

    expect(result.current.lines).toHaveLength(1)
    expect(result.current.lines[0].quantity).toBe(2)
  })

  it('abre y cierra el carrito lateral', () => {
    const { result } = renderHook(() => useCart(), { wrapper })
    expect(result.current.isOpen).toBe(false)
    act(() => result.current.openCart())
    expect(result.current.isOpen).toBe(true)
    act(() => result.current.closeCart())
    expect(result.current.isOpen).toBe(false)
  })

  it('persiste en el navegador y se puede vaciar', () => {
    const first = renderHook(() => useCart(), { wrapper })
    act(() => first.result.current.add(product(7, 1000)))
    first.unmount()

    const second = renderHook(() => useCart(), { wrapper })
    expect(second.result.current.count).toBe(1)
    act(() => second.result.current.clear())
    expect(second.result.current.count).toBe(0)
  })
})
