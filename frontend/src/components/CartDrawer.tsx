import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowRightIcon, TrashIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { useCart } from '../context/CartContext'
import { useSettings } from '../context/SettingsContext'
import { formatMoney } from '../lib/format'

/**
 * Carrito lateral: se abre al agregar un producto o desde el ícono del header.
 * El pago y los datos del cliente siguen en /carrito ("Finalizar pedido").
 */
export function CartDrawer() {
  const { lines, count, totalCents, setQuantity, remove, isOpen, closeCart } = useCart()
  const { site } = useSettings()
  const { pathname } = useLocation()
  const closeButton = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)

  // Cambiar de página lo cierra (p. ej. "Finalizar pedido" o un link del header).
  useEffect(() => {
    closeCart()
  }, [pathname, closeCart])

  // Foco: al abrir va al botón de cerrar; al cerrar vuelve a donde estaba.
  useEffect(() => {
    if (isOpen) {
      returnFocus.current = document.activeElement as HTMLElement | null
      closeButton.current?.focus()
    } else if (returnFocus.current) {
      returnFocus.current.focus?.()
      returnFocus.current = null
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeCart()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, closeCart])

  return (
    <div
      className={`fixed inset-0 z-[65] transition-[visibility] duration-500 ${isOpen ? 'visible' : 'invisible'}`}
      aria-hidden={!isOpen}
    >
      <div
        className={`absolute inset-0 bg-ink/60 transition-opacity duration-500 ease-smooth ${isOpen ? 'opacity-100' : 'opacity-0'}`}
        onClick={closeCart}
        data-testid="cart-overlay"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-drawer-title"
        className={`absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-bone text-ink shadow-2xl transition-transform duration-500 ease-smooth ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <header className="flex items-center justify-between border-b border-ink/15 px-5 py-4 sm:px-6">
          <div>
            <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-ink/45">Tu carrito</p>
            <h2 id="cart-drawer-title" className="font-display text-xl font-extrabold tracking-tight">
              {count === 0 ? 'Vacío' : `${count} ${count === 1 ? 'producto' : 'productos'}`}
            </h2>
          </div>
          <button
            ref={closeButton}
            type="button"
            onClick={closeCart}
            className="flex h-10 w-10 items-center justify-center transition-opacity hover:opacity-60"
            aria-label="Cerrar carrito"
          >
            <XMarkIcon className="h-6 w-6" />
          </button>
        </header>

        {count === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
            <p className="font-display text-2xl font-extrabold tracking-tight">Tu carrito está vacío.</p>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-ink/55">
              {site.shopOpen
                ? 'Agregá pomadas, gorras o camisetas y retiralas en el studio.'
                : 'Por ahora no tenemos productos a la venta en línea.'}
            </p>
            {site.shopOpen ? (
              <Link to="/tienda" onClick={closeCart} className="btn-solid mt-7">
                Ir a la tienda
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <Link to="/reservar" onClick={closeCart} className="btn-solid mt-7">
                Reservar cita
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        ) : (
          <>
            <ul className="flex-1 divide-y divide-ink/10 overflow-y-auto overscroll-contain px-5 sm:px-6">
              {lines.map((line) => {
                const { product, quantity } = line
                return (
                  <li key={product.id} className="flex gap-4 py-5">
                    <img src={product.image_url} alt="" className="h-20 w-20 shrink-0 bg-concrete/15 object-cover" />

                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-start justify-between gap-3">
                        <p className="font-display text-base font-semibold leading-tight">{product.name}</p>
                        <p className="shrink-0 font-mono text-[12px]">{formatMoney(product.price_cents * quantity)}</p>
                      </div>
                      <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.14em] text-ink/40">
                        {formatMoney(product.price_cents)} c/u
                      </p>

                      <div className="mt-auto flex items-center justify-between pt-3">
                        <div className="flex items-center border border-ink/20">
                          <button
                            type="button"
                            onClick={() => setQuantity(product.id, quantity - 1)}
                            className="h-8 w-8 font-mono text-sm transition-colors hover:bg-ink hover:text-bone"
                            aria-label={`Quitar uno de ${product.name}`}
                          >
                            −
                          </button>
                          <span className="w-8 text-center font-mono text-[12px]" aria-live="polite">
                            {quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => setQuantity(product.id, quantity + 1)}
                            disabled={quantity >= product.stock}
                            className="h-8 w-8 font-mono text-sm transition-colors hover:bg-ink hover:text-bone disabled:pointer-events-none disabled:opacity-30"
                            aria-label={`Agregar uno de ${product.name}`}
                          >
                            +
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => remove(product.id)}
                          className="flex h-8 w-8 items-center justify-center text-ink/40 transition-colors hover:text-red-700"
                          aria-label={`Quitar ${product.name} del carrito`}
                        >
                          <TrashIcon className="h-4 w-4" />
                        </button>
                      </div>
                      {quantity >= product.stock && (
                        <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.12em] text-brass">
                          Máximo disponible
                        </p>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>

            <footer className="border-t border-ink/15 px-5 py-5 sm:px-6">
              <div className="flex items-baseline justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink/55">Subtotal</span>
                <span className="font-display text-2xl font-extrabold tracking-tight">{formatMoney(totalCents)}</span>
              </div>
              <p className="mt-1 text-xs text-ink/50">Cupones y datos de retiro en el siguiente paso. Retiro en studio · sin envío.</p>

              <Link to="/carrito" onClick={closeCart} className="btn-solid mt-5 w-full">
                Finalizar pedido
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </Link>
              <button
                type="button"
                onClick={closeCart}
                className="link-underline mx-auto mt-4 block font-mono text-[10px] uppercase tracking-[0.16em] text-ink/60"
              >
                Seguir comprando
              </button>
            </footer>
          </>
        )}
      </aside>
    </div>
  )
}
