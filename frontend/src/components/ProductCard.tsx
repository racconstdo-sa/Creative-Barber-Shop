import { useEffect, useId, useRef, useState } from 'react'
import { PlusIcon, XMarkIcon } from '@heroicons/react/24/outline'
import type { Product } from '../types'
import { categoryLabel, formatMoney, LOW_STOCK } from '../lib/format'
import { useCart } from '../context/CartContext'

/** Estado del producto frente al carrito: lo comparten la tarjeta y la vista de detalle. */
function useProductCart(product: Product) {
  const { add, lines, openCart } = useCart()

  const inCart = lines.find((line) => line.product.id === product.id)?.quantity ?? 0
  const soldOut = product.stock <= 0
  const atMax = !soldOut && inCart >= product.stock
  const disabled = soldOut || atMax

  // Al agregar se abre el carrito lateral: confirma la acción y deja finalizar el pedido.
  const addToCart = () => {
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

  return { inCart, soldOut, atMax, disabled, addToCart, label }
}

function stockNote(product: Product): string | null {
  if (product.stock <= 0) return 'Agotado'
  if (product.stock <= LOW_STOCK) return product.stock === 1 ? 'Queda 1' : `Quedan ${product.stock}`
  return null
}

export function ProductCard({ product }: { product: Product }) {
  const { inCart, soldOut, atMax, disabled, addToCart, label } = useProductCart(product)
  const [detailOpen, setDetailOpen] = useState(false)
  const category = categoryLabel(product.category)
  const note = stockNote(product)

  return (
    <article className="group flex h-full flex-col">
      <div className="relative aspect-[4/5] overflow-hidden bg-concrete/15">
        <button
          type="button"
          onClick={() => setDetailOpen(true)}
          className="block h-full w-full focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ink"
          aria-label={`Ver detalles de ${product.name}`}
        >
          <img
            src={product.image_url}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-700 ease-smooth group-hover:scale-[1.04]"
          />
        </button>
        {category && (
          <span className="pointer-events-none absolute left-3 top-3 bg-bone/95 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-ink">
            {category}
          </span>
        )}
        {soldOut ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-ink/60 font-mono text-xs uppercase tracking-[0.24em] text-bone">
            Agotado
          </div>
        ) : (
          <button
            type="button"
            onClick={addToCart}
            disabled={atMax}
            className="absolute bottom-3 right-3 flex h-11 w-11 items-center justify-center rounded-full bg-ink text-bone shadow-lg transition-all duration-300 ease-smooth hover:scale-105 hover:bg-brass hover:text-ink focus-visible:scale-105 disabled:pointer-events-none disabled:opacity-40 sm:translate-y-2 sm:opacity-0 sm:group-hover:translate-y-0 sm:group-hover:opacity-100 sm:focus-visible:translate-y-0 sm:focus-visible:opacity-100"
            aria-label={`Agregar ${product.name} al carrito`}
          >
            <PlusIcon className="h-5 w-5" />
          </button>
        )}
      </div>

      <div className="flex flex-1 flex-col pt-4">
        <div className="flex items-start justify-between gap-4">
          <h3 className="font-display text-xl font-bold leading-tight tracking-tight sm:text-2xl">
            <button type="button" onClick={() => setDetailOpen(true)} className="text-left hover:underline hover:underline-offset-4">
              {product.name}
            </button>
          </h3>
          <p className="shrink-0 pt-0.5 font-display text-lg font-bold tracking-tight sm:text-xl">{formatMoney(product.price_cents)}</p>
        </div>
        {product.description && (
          <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-ink/65">{product.description}</p>
        )}
        {note && !soldOut && (
          <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.16em] text-ink">
            <span aria-hidden className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-brass align-middle" />
            {note}
          </p>
        )}

        <div className="mt-auto pt-4">
          <button
            type="button"
            onClick={addToCart}
            disabled={disabled}
            className={`flex w-full items-center justify-between border-t border-ink/20 pt-3 text-left font-mono text-[11px] uppercase tracking-[0.18em] transition-colors ${
              disabled ? 'cursor-not-allowed text-ink/40' : 'text-ink/80 hover:text-ink'
            }`}
          >
            <span>{label}</span>
            <span aria-hidden>{inCart > 0 && !disabled ? '+' : '→'}</span>
          </button>
        </div>
      </div>

      {detailOpen && <ProductDetail product={product} onClose={() => setDetailOpen(false)} />}
    </article>
  )
}

/** Vista de detalle: foto grande, descripción completa, stock y botón de agregar. */
function ProductDetail({ product, onClose }: { product: Product; onClose: () => void }) {
  const { soldOut, disabled, addToCart, label } = useProductCart(product)
  const closeButton = useRef<HTMLButtonElement>(null)
  // onClose llega como función nueva en cada render; el ref evita re-ejecutar el efecto de foco.
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  const titleId = useId()
  const category = categoryLabel(product.category)
  const note = stockNote(product)

  useEffect(() => {
    const returnFocus = document.activeElement as HTMLElement | null
    closeButton.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current()
    }
    window.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      returnFocus?.focus?.()
    }
  }, [])

  return (
    <div className="fixed inset-0 z-[66] flex items-end justify-center sm:items-center sm:p-6">
      <div className="absolute inset-0 bg-ink/60" onClick={onClose} data-testid="product-overlay" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative grid max-h-[92vh] w-full max-w-4xl overflow-y-auto bg-bone text-ink shadow-2xl sm:grid-cols-2"
      >
        <button
          ref={closeButton}
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center bg-bone/90 transition-opacity hover:opacity-70"
          aria-label="Cerrar detalle"
        >
          <XMarkIcon className="h-6 w-6" />
        </button>

        <div className="relative aspect-[4/5] bg-concrete/15 sm:aspect-auto sm:min-h-[28rem]">
          <img src={product.image_url} alt={product.name} className="absolute inset-0 h-full w-full object-cover" />
        </div>

        <div className="flex flex-col p-6 sm:p-8">
          {category && <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-ink/60">{category}</p>}
          <h2 id={titleId} className="mt-2 pr-10 font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
            {product.name}
          </h2>
          <p className="mt-3 font-display text-2xl font-bold tracking-tight">{formatMoney(product.price_cents)}</p>
          <p className={`mt-2 font-mono text-[11px] uppercase tracking-[0.16em] ${soldOut ? 'text-ink/50' : 'text-ink'}`}>
            {note ?? 'Disponible'}
          </p>

          {product.description && (
            <p className="mt-5 whitespace-pre-line text-base leading-relaxed text-ink/75">{product.description}</p>
          )}

          <div className="mt-auto pt-8">
            <button
              type="button"
              onClick={() => {
                addToCart()
                onClose()
              }}
              disabled={disabled}
              className="btn-solid w-full disabled:cursor-not-allowed disabled:opacity-50"
            >
              {label}
            </button>
            <ul className="mt-5 space-y-1.5 text-sm text-ink/65">
              <li>Retiro en el studio, sin envíos.</li>
              <li>Pagás al retirar.</li>
              <li>Te escribimos por WhatsApp cuando esté listo.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}
