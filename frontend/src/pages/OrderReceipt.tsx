import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowTopRightOnSquareIcon, CheckCircleIcon } from '@heroicons/react/24/outline'
import { api, ApiError } from '../lib/api'
import { formatDateTime, formatMoney, statusLabel, statusTone } from '../lib/format'
import { useSettings } from '../context/SettingsContext'
import { PageHero } from '../components/PageHero'
import type { Order, OrderStatus } from '../types'
import { waLink } from '../data/site'

const steps: { key: OrderStatus; label: string; note: string }[] = [
  { key: 'pending', label: 'Recibido', note: 'Estamos preparando tu pedido.' },
  { key: 'ready', label: 'Listo para recoger', note: 'Pasá por el studio a retirarlo.' },
  { key: 'delivered', label: 'Entregado', note: '¡Gracias! Nos vemos en la próxima.' },
]

export function OrderReceipt() {
  const { code = '' } = useParams()
  const { site } = useSettings()
  const [order, setOrder] = useState<Order | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await api.order(code)
      setOrder(result.order)
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.firstError() : 'No pudimos consultar el pedido.')
    } finally {
      setLoading(false)
    }
  }, [code])

  useEffect(() => {
    void load()
  }, [load])

  const currentIndex = steps.findIndex((step) => step.key === order?.status)

  return (
    <>
      <PageHero
        eyebrow="Tu pedido"
        title="Seguí tu"
        script="pedido"
        description="Guardá esta página: acá podés ver el estado de tu compra y el comprobante cuando quieras."
      />

      <section className="bg-bone py-14 sm:py-20">
        <div className="container-x max-w-3xl">
          {loading && (
            <div className="h-64 animate-pulse border border-ink/15 bg-paper" />
          )}

          {!loading && error && (
            <div className="border border-red-900/20 bg-red-50 p-6 text-sm text-red-800">
              <p>{error}</p>
              <Link to="/tienda" className="btn-solid mt-5">
                Volver a la tienda
              </Link>
            </div>
          )}

          {!loading && order && (
            <div className="space-y-5">
              <div className="border border-ink/15 bg-paper p-6 sm:p-8">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="eyebrow text-brass">Código de retiro</p>
                    <p className="mt-2 font-mono text-3xl tracking-[0.12em]">{order.code}</p>
                    <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-ink/40">
                      {order.created_at ? formatDateTime(order.created_at) : ''}
                    </p>
                  </div>
                  <span
                    className={`border px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.12em] ${
                      statusTone[order.status] ?? 'border-ink/20'
                    }`}
                  >
                    {statusLabel[order.status] ?? order.status}
                  </span>
                </div>

                {order.status !== 'cancelled' && (
                  <ol className="mt-8 grid gap-3 border-t border-ink/10 pt-6 sm:grid-cols-3">
                    {steps.map((step, index) => {
                      const done = index <= currentIndex
                      return (
                        <li key={step.key} className="flex gap-2">
                          <CheckCircleIcon
                            className={`mt-0.5 h-4 w-4 shrink-0 ${done ? 'text-brass' : 'text-ink/20'}`}
                          />
                          <div>
                            <p className={`text-sm font-medium ${done ? '' : 'text-ink/35'}`}>{step.label}</p>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-ink/45">{step.note}</p>
                          </div>
                        </li>
                      )
                    })}
                  </ol>
                )}

                <div className="mt-8 divide-y divide-ink/10 border-y border-ink/10">
                  {order.items.map((item) => (
                    <div key={item.name} className="flex items-baseline justify-between gap-4 py-3 text-sm">
                      <span>
                        {item.quantity} × {item.name}
                      </span>
                      <span className="font-mono text-[12px]">{formatMoney(item.line_total_cents)}</span>
                    </div>
                  ))}
                </div>

                {(order.discount_cents ?? 0) > 0 && (
                  <div className="flex items-baseline justify-between pt-3 text-sm text-emerald-700">
                    <span>Descuento{order.coupon_code ? ` (${order.coupon_code})` : ''}</span>
                    <span className="font-mono text-[12px]">-{formatMoney(order.discount_cents || 0)}</span>
                  </div>
                )}
                <div className="flex items-baseline justify-between pt-4">
                  <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink/50">Total</span>
                  <span className="font-mono text-lg">{formatMoney(order.total_cents)}</span>
                </div>

                <div className="mt-6 text-[11px] leading-relaxed text-ink/55">
                  <p className="font-medium text-ink">Retiro en el studio</p>
                  <p>{site.address} · {site.city}</p>
                </div>

                <div className="mt-7 flex flex-wrap gap-2">
                  {site.whatsapp && (
                    <a
                      href={waLink(site.whatsapp, `Hola ${site.name}, quiero consultar por mi pedido ${order.code}.`)}
                      target="_blank"
                      rel="noreferrer"
                      className="btn-solid"
                    >
                      Consultar por WhatsApp
                      <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />
                    </a>
                  )}
                  <button type="button" onClick={() => void load()} className="btn-outline">
                    Actualizar estado
                  </button>
                  <Link to="/tienda" className="btn-outline">
                    Seguir mirando
                  </Link>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  )
}
