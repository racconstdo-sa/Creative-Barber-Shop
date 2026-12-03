import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { Product } from '../types'

export type CartLine = {
  product: Product
  quantity: number
}

type CartContextValue = {
  lines: CartLine[]
  count: number
  totalCents: number
  add: (product: Product, quantity?: number) => void
  setQuantity: (productId: number, quantity: number) => void
  remove: (productId: number) => void
  clear: () => void
  /** Drawer lateral del carrito. */
  isOpen: boolean
  openCart: () => void
  closeCart: () => void
}

const STORAGE_KEY = 'cn_cart'
const CartContext = createContext<CartContextValue | null>(null)

function readCart(): CartLine[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as CartLine[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>(readCart)
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lines))
  }, [lines])

  const add = useCallback((product: Product, quantity = 1) => {
    if (product.stock <= 0 || quantity <= 0) return

    setLines((current) => {
      const existing = current.find((line) => line.product.id === product.id)

      if (existing) {
        return current.map((line) =>
          line.product.id === product.id
            ? { ...line, quantity: Math.min(product.stock, line.quantity + quantity) }
            : line,
        )
      }

      return [...current, { product, quantity: Math.min(product.stock, quantity) }]
    })
  }, [])

  const setQuantity = useCallback((productId: number, quantity: number) => {
    setLines((current) =>
      current
        .map((line) =>
          line.product.id === productId
            ? { ...line, quantity: Math.max(0, Math.min(line.product.stock, quantity)) }
            : line,
        )
        .filter((line) => line.quantity > 0),
    )
  }, [])

  const remove = useCallback((productId: number) => {
    setLines((current) => current.filter((line) => line.product.id !== productId))
  }, [])

  const clear = useCallback(() => setLines([]), [])
  const openCart = useCallback(() => setIsOpen(true), [])
  const closeCart = useCallback(() => setIsOpen(false), [])

  const count = lines.reduce((total, line) => total + line.quantity, 0)
  const totalCents = lines.reduce((total, line) => total + line.product.price_cents * line.quantity, 0)

  const value = useMemo(
    () => ({ lines, count, totalCents, add, setQuantity, remove, clear, isOpen, openCart, closeCart }),
    [lines, count, totalCents, add, setQuantity, remove, clear, isOpen, openCart, closeCart],
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart() {
  const context = useContext(CartContext)

  if (!context) throw new Error('useCart debe usarse dentro de CartProvider')

  return context
}
