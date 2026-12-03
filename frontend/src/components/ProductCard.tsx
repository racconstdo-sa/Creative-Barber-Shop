import { PlusIcon } from '@heroicons/react/24/outline'
import type { Product } from '../types'
import { formatMoney } from '../lib/format'
import { useCart } from '../context/CartContext'

export function ProductCard({ product }: { product: Product }) {
  const { add, lines, openCart } = useCart()

  const inCart = lines.find((line) => line.product.id === product.id)?.quantity ?? 0
  const soldOut = product.stock <= 0
  const atMax = !soldOut && inCart >= product.stock
  const disabled = soldOut || atMax

  // Al agregar se abre el carrito lateral: confirma la acción y deja finalizar el pedido.
  const handleAdd = () => {
    if (disabled) return
    add(product)
    openCart()
  }

  const label = soldOut
    ? 'Sin existencias'
    : atMax
      ? 'Máximo disponible'
      : inCart > 0
        ? `Agregar otro · ${inCart} en el carrito`
        : 'Agregar al carrito'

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
        {soldOut ? (
          <div className="absolute inset-0 flex items-center justify-center bg-ink/60 font-mono text-[10px] uppercase tracking-[0.24em] text-bone">
            Agotado
          </div>
        ) : (
          <button
            type="button"
            onClick={handleAdd}
            disabled={atMax}
            className="absolute bottom-3 right-3 flex h-11 w-11 items-center justify-center rounded-full bg-ink text-bone shadow-lg transition-all duration-300 ease-smooth hover:scale-105 hover:bg-brass hover:text-ink focus-visible:scale-105 disabled:pointer-events-none disabled:opacity-40 sm:translate-y-2 sm:opacity-0 sm:group-hover:translate-y-0 sm:group-hover:opacity-100 sm:focus-visible:translate-y-0 sm:focus-visible:opacity-100"
            aria-label={`Agregar ${product.name} al carrito`}
          >
            <PlusIcon className="h-5 w-5" />
          </button>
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
        disabled={disabled}
        className={`mt-4 flex items-center justify-between border-t border-ink/20 pt-3 text-left font-mono text-[10px] uppercase tracking-[0.18em] transition-colors ${
          disabled ? 'cursor-not-allowed text-concrete' : 'text-ink/70 hover:text-ink'
        }`}
      >
        <span>{label}</span>
        <span aria-hidden>{inCart > 0 && !disabled ? '+' : '→'}</span>
      </button>
    </article>
  )
}
