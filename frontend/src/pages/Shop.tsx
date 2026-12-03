import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useAsync } from '../lib/useAsync'
import { SitePageHero } from '../components/PageHero'
import { GiftCardBalance } from '../components/GiftCardBalance'
import { useSettings } from '../context/SettingsContext'
import { useCart } from '../context/CartContext'
import { fillTokens } from '../data/site'
import { ProductCard } from '../components/ProductCard'
import { Reveal } from '../components/Reveal'

const filters = [
  { key: 'todo', label: 'Todo' },
  { key: 'merch', label: 'Merch' },
  { key: 'cuidado', label: 'Cuidado' },
]

export function Shop() {
  const { site, loading: settingsLoading } = useSettings()
  const { data, loading, error } = useAsync(() => api.products())
  const { count, openCart } = useCart()
  const [filter, setFilter] = useState('todo')

  const products = data?.data ?? []
  // Tienda deshabilitada desde el admin, o sin ningún producto publicado.
  const closed = data?.shop_enabled === false || (!loading && !error && products.length === 0) || (!settingsLoading && !site.shopOpen)
  const visible = filter === 'todo' ? products : products.filter((product) => product.category === filter)

  return (
    <>
      <SitePageHero page="shop">
        {!closed && (
          <button type="button" onClick={openCart} className="btn-brass">
            Ver mi carrito{count > 0 ? ` (${count})` : ''}
          </button>
        )}
      </SitePageHero>

      <section className="bg-bone py-14 sm:py-20">
        <div className="container-x">
          {closed ? (
            <div className="border border-ink/15 bg-paper p-8 text-center sm:p-14">
              <p className="font-display text-2xl font-extrabold tracking-tight">La tienda no está disponible por ahora.</p>
              <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink/55">
                No tenemos productos a la venta en línea en este momento. Volvé pronto o preguntá en el studio.
              </p>
              <Link to="/reservar" className="btn-solid mt-7">
                Reservar cita
              </Link>
            </div>
          ) : (
          <>
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ink/15 pb-4">
            <div className="flex flex-wrap gap-2">
              {filters.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setFilter(item.key)}
                  className={`px-4 py-2 font-mono text-[10px] uppercase tracking-[0.16em] transition-colors ${
                    filter === item.key
                      ? 'bg-ink text-bone'
                      : 'border border-ink/20 text-ink/60 hover:border-ink hover:text-ink'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink/40">
              Retiro en studio · Sin envío
            </p>
          </div>

          {loading && (
            <div className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, index) => (
                <div key={index} className="space-y-3">
                  <div className="aspect-[4/5] animate-pulse bg-ink/5" />
                  <div className="h-4 w-2/3 animate-pulse bg-ink/5" />
                </div>
              ))}
            </div>
          )}

          {error && (
            <div className="mt-8 border border-red-900/20 bg-red-50 p-6 text-sm text-red-800">
              No pudimos cargar la tienda ({error}).
            </div>
          )}

          <div className="mt-10 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((product, index) => (
              <Reveal key={product.id} delay={(index % 3) * 60}>
                <ProductCard product={product} />
              </Reveal>
            ))}
          </div>

          {!loading && !error && visible.length === 0 && (
            <p className="mt-12 text-sm text-ink/50">No hay productos en esta categoría todavía.</p>
          )}
          </>
          )}

          {!closed && (
          <Reveal>
            <div className="mt-16 grid gap-4 border border-ink/15 bg-paper p-6 sm:grid-cols-3 sm:p-8">
              {site.pages.shop_steps.map(({ title, text }, index) => (
                <div key={index} className="flex gap-4">
                  <span className="font-mono text-[10px] text-brass">0{index + 1}</span>
                  <div>
                    <p className="font-display text-base font-semibold">{fillTokens(title, site)}</p>
                    <p className="mt-1 text-sm leading-relaxed text-ink/55">{fillTokens(text, site)}</p>
                  </div>
                </div>
              ))}
            </div>
          </Reveal>
          )}

          <div className="mt-6 max-w-xl">
            <GiftCardBalance />
          </div>
        </div>
      </section>
    </>
  )
}
