import { useState } from 'react'
import type { Product } from '../types'
import { formatMoney } from '../lib/format'
import { useCart } from '../context/CartContext'
import { useToast } from '../context/ToastContext'

export function ProductCard({ product }: { product: Product }) {
  const { add } = useCart()
  const { toast } = useToast()
  const [added, setAdded] = useState(false)

  const soldOut = product.stock <= 0

  const handleAdd = () => {
    if (soldOut) return
    add(product)
    setAdded(true)
    toast(`${product.name} · agregado al carrito`)
    window.setTimeout(() => setAdded(false), 1600)
  }

  return (
    <article className="group flex flex-col">
      <div className="relative aspect-[4/5] overflow-hidden bg-concrete/15">
        <img
          src={product.image_url}
          alt={product.name}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-700 ease-smooth group-hover:scale-[1.04]"
        />
        <div className="absolute left-3 top-3 bg-bone/90 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.16em] text-ink">
          Solo en el studio
        </div>
        {soldOut && (
          <div className="absolute inset-0 flex items-center justify-center bg-ink/60 font-mono text-[10px] uppercase tracking-[0.24em] text-bone">
            Agotado
          </div>
        )}
      </div>

      <div className="flex items-start justify-between gap-4 pt-4">
        <div>
          <h3 className="font-display text-lg font-semibold leading-tight">{product.name}</h3>
          <p className="mt-1 text-xs leading-relaxed text-ink/55">{product.description}</p>
        </div>
        <p className="shrink-0 font-mono text-[12px] tracking-wide">{formatMoney(product.price_cents)}</p>
      </div>

      <button
        type="button"
        onClick={handleAdd}
        disabled={soldOut}
        className={`mt-4 flex items-center justify-between border-t border-ink/20 pt-3 text-left font-mono text-[10px] uppercase tracking-[0.18em] transition-colors ${
          soldOut ? 'cursor-not-allowed text-concrete' : 'text-ink/70 hover:text-ink'
        }`}
      >
        <span>{soldOut ? 'Sin existencias' : added ? 'Agregado ✓' : 'Agregar al carrito'}</span>
        <span aria-hidden>→</span>
      </button>
    </article>
  )
}
