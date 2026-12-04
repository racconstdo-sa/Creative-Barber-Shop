// Admin · OrdersTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import { ArrowPathIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import { cashMethodLabels, formatDateTime, formatMoney, paymentLabels, statusLabel } from '../../lib/format'
import type { AdminOrder, CashMethod } from '../../types'
import { EmptyState, LoadingRows, SectionHeader } from './ui'
import { formatPhone } from '../../lib/phone'
import type { SearchFocus } from './AdminSearch'

export const orderStatuses = ['pending', 'ready', 'delivered', 'cancelled'] as const

/** Con tarjeta o transferencia se pide el n.º de comprobante (en efectivo no hay). */
const needsReference = (method: CashMethod) => method === 'card' || method === 'transfer'

export function OrdersTab({ focus }: { focus?: SearchFocus | null } = {}) {
  const { toast } = useToast()
  const [items, setItems] = useState<AdminOrder[]>([])
  const [summary, setSummary] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await api.admin.orders()
      setItems(result.data)
      setSummary(result.summary)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar los pedidos.', 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    void load()
  }, [load])

  // Buscador global: resalta el pedido elegido o filtra la lista con el texto buscado.
  const [highlight, setHighlight] = useState<string | null>(null)
  const [filterQ, setFilterQ] = useState('')
  useEffect(() => {
    if (!focus) return
    setHighlight(focus.code ?? null)
    setFilterQ(focus.code ? '' : (focus.q ?? ''))
  }, [focus])
  useEffect(() => {
    if (!highlight || loading) return
    document.getElementById(`order-${highlight}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    const timer = window.setTimeout(() => setHighlight(null), 4000)
    return () => window.clearTimeout(timer)
  }, [highlight, loading])
  const needle = filterQ.trim().toLowerCase()
  const needleDigits = needle.replace(/\D+/g, '')
  const visible = needle
    ? items.filter((o) =>
        [o.code, o.customer_name, o.customer_email].some((v) => (v ?? '').toLowerCase().includes(needle)) ||
        (needleDigits.length >= 4 && (o.customer_phone ?? '').replace(/\D+/g, '').includes(needleDigits)))
    : items

  const [deliverMethod, setDeliverMethod] = useState<Record<number, CashMethod>>({})
  const [deliverReference, setDeliverReference] = useState<Record<number, string>>({})

  const updateStatus = async (order: AdminOrder, status: string) => {
    const method = deliverMethod[order.id] ?? 'cash'
    const reference = (deliverReference[order.id] ?? '').trim()

    if (status === 'delivered' && needsReference(method) && !reference) {
      toast(method === 'card' ? 'Anotá el número de autorización del voucher de la tarjeta.' : 'Anotá el número de la transferencia.', 'error')
      return
    }

    setBusy(order.code)
    try {
      const result = await api.admin.updateOrderStatus(
        order.id,
        status,
        status === 'delivered' ? method : undefined,
        status === 'delivered' && needsReference(method) ? reference : undefined,
      )
      toast(result.message)
      await load()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos actualizar el pedido.', 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Pedidos"
        description="Los pedidos de la tienda para retiro en el studio. Marcá cuando estén listos y cuando se entreguen."
        action={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void api.admin.exportOrders().catch((e) => toast(e instanceof ApiError ? e.firstError() : 'No pudimos exportar.', 'error'))}
              className="btn-outline-light"
            >
              Exportar CSV
            </button>
            <button type="button" onClick={() => void load()} className="btn-outline-light">
              <ArrowPathIcon className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-4">
        {orderStatuses.map((status) => (
          <div key={status} className="border border-bone/15 p-4">
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">
              {statusLabel[status] ?? status}
            </p>
            <p className="mt-2 font-display text-2xl font-extrabold">{summary[status] ?? 0}</p>
          </div>
        ))}
      </div>

      {loading ? (
        <LoadingRows />
      ) : items.length === 0 ? (
        <EmptyState text="Todavía no hay pedidos." />
      ) : (
        <div className="space-y-3">
          {needle && (
            <div className="flex flex-wrap items-center justify-between gap-3 border border-brass/40 bg-brass/10 px-4 py-2 text-sm">
              <span>
                {visible.length} pedido(s) con <strong>«{filterQ}»</strong>
              </span>
              <button type="button" onClick={() => setFilterQ('')} className="font-mono text-[10px] uppercase tracking-[0.14em] text-bone/70 hover:text-bone">
                Quitar filtro
              </button>
            </div>
          )}
          {visible.map((order) => (
            <div
              key={order.code}
              id={`order-${order.code}`}
              className={`border p-4 transition-colors duration-700 sm:p-5 ${highlight === order.code ? 'border-brass bg-brass/10' : 'border-bone/12 bg-white/[0.02]'}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/35">{order.code}</p>
                  <p className="mt-1 font-display text-lg font-semibold">{order.customer_name}</p>
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-bone/35">
                    {formatPhone(order.customer_phone)} · {formatMoney(order.total_cents)}{order.discount_cents ? ` (desc. ${formatMoney(order.discount_cents)}${order.coupon_code ? ` ${order.coupon_code}` : ""})` : ""}
                  </p>
                  <p className="mt-1 text-[11px] text-bone/35">
                    {order.created_at ? formatDateTime(order.created_at) : ''}
                  </p>
                </div>
                <span className="border border-bone/20 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/60">
                  {statusLabel[order.status] ?? order.status}
                </span>
              </div>

              <div className="mt-3 divide-y divide-bone/10 border-y border-bone/10 text-sm">
                {order.items.map((item) => (
                  <div key={`${order.code}-${item.name}`} className="flex justify-between py-2">
                    <span>
                      {item.quantity} × {item.name}
                    </span>
                    <span className="font-mono text-[11px]">{formatMoney(item.line_total_cents)}</span>
                  </div>
                ))}
              </div>

              {order.notes && <p className="mt-3 text-xs text-bone/45">Nota: {order.notes}</p>}

              <div className="mt-4 flex flex-wrap gap-2">
                {order.status === 'pending' && (
                  <>
                    <button
                      type="button"
                      disabled={busy === order.code}
                      onClick={() => void updateStatus(order, 'ready')}
                      className="btn-brass text-[9px] disabled:opacity-40"
                    >
                      Marcar listo
                    </button>
                    <button
                      type="button"
                      disabled={busy === order.code}
                      onClick={() => void updateStatus(order, 'cancelled')}
                      className="btn-outline-light text-[9px] disabled:opacity-40"
                    >
                      Cancelar pedido
                    </button>
                  </>
                )}
                {order.status === 'ready' && (
                  <>
                    <select
                      value={deliverMethod[order.id] ?? 'cash'}
                      onChange={(e) => setDeliverMethod((m) => ({ ...m, [order.id]: e.target.value as CashMethod }))}
                      className="field-light max-w-[150px] py-1.5 text-xs"
                      aria-label="Medio de pago"
                    >
                      {Object.entries(cashMethodLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                    {needsReference(deliverMethod[order.id] ?? 'cash') && (
                      <input
                        type="text"
                        value={deliverReference[order.id] ?? ''}
                        onChange={(e) => setDeliverReference((r) => ({ ...r, [order.id]: e.target.value }))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void updateStatus(order, 'delivered')
                        }}
                        maxLength={60}
                        placeholder={(deliverMethod[order.id] ?? 'cash') === 'card' ? 'N.º de autorización' : 'N.º de transferencia'}
                        aria-label={(deliverMethod[order.id] ?? 'cash') === 'card' ? 'Número de autorización de la tarjeta' : 'Número de transferencia'}
                        className="field-light max-w-[190px] py-1.5 text-xs"
                      />
                    )}
                    <button
                      type="button"
                      disabled={busy === order.code}
                      onClick={() => void updateStatus(order, 'delivered')}
                      className="btn-brass text-[9px] disabled:opacity-40"
                    >
                      Entregado y cobrado
                    </button>
                  </>
                )}
                {order.status === 'delivered' && order.payment_method && (
                  <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-bone/45">
                    Pagado · {paymentLabels[order.payment_method]}
                    {order.payment_reference && ` · N.º ${order.payment_reference}`}
                  </span>
                )}
                {(order.status === 'delivered' || order.status === 'cancelled') && (
                  <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-bone/30">
                    Sin acciones pendientes
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Dashboard                                                           */
/* ------------------------------------------------------------------ */
