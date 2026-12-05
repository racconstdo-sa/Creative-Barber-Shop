// Admin · OrdersTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import { ArrowPathIcon, ChevronRightIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import { cashMethodLabels, formatDateTime, formatMoney, paymentLabels, statusLabel } from '../../lib/format'
import type { AdminOrder, CashMethod } from '../../types'
import { EmptyState, LoadMore, LoadingRows, Modal, ScrollBox, SectionHeader, SubTabs, usePagedList, useRememberedTab } from './ui'
import { formatPhone } from '../../lib/phone'
import type { SearchFocus } from './AdminSearch'

export const orderStatuses = ['pending', 'ready', 'delivered', 'cancelled'] as const
type OrderStatusKey = (typeof orderStatuses)[number]

// Pestañas por estado, en el orden en que se atiende un pedido; "Todos" al final.
const orderTabs = [
  { key: 'pending', label: 'Por preparar' },
  { key: 'ready', label: 'Listos' },
  { key: 'delivered', label: 'Entregados' },
  { key: 'cancelled', label: 'Cancelados' },
  { key: 'all', label: 'Todos' },
] as const
type OrderTabKey = (typeof orderTabs)[number]['key']
const orderTabKeys = orderTabs.map((t) => t.key)

/** Con tarjeta o transferencia se pide el n.º de comprobante (en efectivo no hay). */
const needsReference = (method: CashMethod) => method === 'card' || method === 'transfer'

const itemsLabel = (order: AdminOrder) => {
  const units = order.items.reduce((sum, item) => sum + item.quantity, 0)
  return `${units} ${units === 1 ? 'producto' : 'productos'}`
}

export function OrdersTab({ focus }: { focus?: SearchFocus | null } = {}) {
  const { toast } = useToast()
  const [tab, setTab] = useRememberedTab<OrderTabKey>('orders', orderTabKeys)
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [summary, setSummary] = useState<Record<string, number>>({})
  const [selected, setSelected] = useState<AdminOrder | null>(null)
  // Pedido a abrir apenas llegue (cuando se eligió desde el buscador global).
  const [openCode, setOpenCode] = useState<string | null>(null)
  const [box, setBox] = useState<HTMLDivElement | null>(null)

  // La búsqueda va al servidor; se espera a que se deje de escribir.
  useEffect(() => {
    const timer = window.setTimeout(() => setQ(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const fetchPage = useCallback(
    (page: number) => api.admin.orders({ status: tab === 'all' ? undefined : tab, q, page, per_page: 20 }),
    [tab, q],
  )
  const list = usePagedList(fetchPage, (cause) => toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar los pedidos.', 'error'))

  useEffect(() => {
    if (list.last) setSummary(list.last.summary)
  }, [list.last])

  // Buscador global: un pedido puntual se busca por su código en "Todos" (puede estar en
  // cualquier estado) y se abre; "Ver todos" filtra la lista con el mismo texto.
  useEffect(() => {
    if (!focus) return
    setTab('all')
    const text = focus.code ?? focus.q ?? ''
    setSearch(text)
    setQ(text)
    setOpenCode(focus.code ?? null)
    // Solo reacciona a un foco nuevo (setTab cambia de identidad en cada render).
  }, [focus])
  useEffect(() => {
    if (!openCode || list.loading) return
    const found = list.items.find((o) => o.code === openCode)
    if (found) setSelected(found)
    setOpenCode(null)
  }, [openCode, list.loading, list.items])

  const total = orderStatuses.reduce((sum, s) => sum + (summary[s] ?? 0), 0)

  // Un pedido que cambió de estado se actualiza en su lugar; si ya no corresponde a la pestaña
  // abierta, sale de la lista. Los contadores se ajustan sin volver a pedir todo.
  const applyUpdate = (before: AdminOrder, updated: AdminOrder) => {
    setSelected((current) => (current?.id === updated.id ? updated : current))
    if (tab !== 'all' && updated.status !== tab) {
      list.setItems((items) => items.filter((o) => o.id !== updated.id))
      list.setTotal((n) => n - 1)
    } else {
      list.setItems((items) => items.map((o) => (o.id === updated.id ? updated : o)))
    }
    setSummary((s) => ({ ...s, [before.status]: Math.max(0, (s[before.status] ?? 0) - 1), [updated.status]: (s[updated.status] ?? 0) + 1 }))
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
            <button type="button" onClick={() => void list.reload()} className="btn-outline-light">
              <ArrowPathIcon className={`h-3.5 w-3.5 ${list.loading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>
        }
      />

      <SubTabs
        label="Pedidos por estado"
        value={tab}
        onChange={setTab}
        tabs={orderTabs.map((t) => ({ key: t.key, label: t.label, count: t.key === 'all' ? total : (summary[t.key] ?? 0) }))}
      />

      <label className="relative block">
        <span className="sr-only">Buscar pedido</span>
        <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-bone/35" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por código, nombre, correo o teléfono"
          className="field-light pl-9"
        />
      </label>

      {list.loading ? (
        <LoadingRows />
      ) : list.items.length === 0 ? (
        <EmptyState text={q ? `No hay pedidos con «${q}» en esta pestaña.` : total === 0 ? 'Todavía no hay pedidos.' : 'No hay pedidos en esta pestaña.'} />
      ) : (
        <ScrollBox ref={setBox} label="Lista de pedidos">
          <ul className="divide-y divide-bone/10">
            {list.items.map((order) => (
              <OrderRow key={order.id} order={order} showStatus={tab === 'all'} onOpen={() => setSelected(order)} onUpdated={applyUpdate} />
            ))}
          </ul>
          <LoadMore hasMore={list.hasMore} loading={list.loadingMore} onLoad={() => void list.loadMore()} root={box} total={list.total} shown={list.items.length} />
        </ScrollBox>
      )}

      {selected && <OrderModal order={selected} onClose={() => setSelected(null)} onUpdated={applyUpdate} />}
    </div>
  )
}

/** Cambia el estado de un pedido y avisa el resultado. Lo usan la fila (atajo) y la ventana. */
function useOrderStatus(onUpdated: (before: AdminOrder, updated: AdminOrder) => void) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const update = async (order: AdminOrder, status: OrderStatusKey, method?: CashMethod, reference?: string) => {
    if (status === 'delivered' && method && needsReference(method) && !reference) {
      toast(method === 'card' ? 'Anotá el número de autorización del voucher de la tarjeta.' : 'Anotá el número de la transferencia.', 'error')
      return
    }
    setBusy(true)
    try {
      const result = await api.admin.updateOrderStatus(order.id, status, status === 'delivered' ? method : undefined, status === 'delivered' && method && needsReference(method) ? reference : undefined)
      toast(result.message)
      onUpdated(order, result.order)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos actualizar el pedido.', 'error')
    } finally {
      setBusy(false)
    }
  }
  return { busy, update }
}

function OrderRow({ order, showStatus, onOpen, onUpdated }: { order: AdminOrder; showStatus: boolean; onOpen: () => void; onUpdated: (before: AdminOrder, updated: AdminOrder) => void }) {
  const { busy, update } = useOrderStatus(onUpdated)

  return (
    <li className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-bone/[0.03]">
      <button type="button" onClick={onOpen} className="grid min-w-0 flex-1 gap-x-4 gap-y-0.5 text-left sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] sm:items-center">
        <span className="min-w-0">
          <span className="block truncate font-display text-base font-semibold">{order.customer_name}</span>
          <span className="block font-mono text-[9px] uppercase tracking-[0.14em] text-bone/35">
            {order.code} · {order.created_at ? formatDateTime(order.created_at) : ''}
          </span>
        </span>
        <span className="text-xs text-bone/50">
          {itemsLabel(order)} · <span className="font-mono text-bone/80">{formatMoney(order.total_cents)}</span>
        </span>
        {showStatus && (
          <span className="w-fit border border-bone/20 px-2 py-0.5 font-mono text-[8px] uppercase tracking-[0.12em] text-bone/55">
            {statusLabel[order.status] ?? order.status}
          </span>
        )}
      </button>

      {/* Atajo para lo más común; entregar pide el medio de pago, así que abre el detalle. */}
      {order.status === 'pending' && (
        <button type="button" disabled={busy} onClick={() => void update(order, 'ready')} className="btn-brass shrink-0 px-3 py-2 text-[9px] disabled:opacity-40">
          Marcar listo
        </button>
      )}
      {order.status === 'ready' && (
        <button type="button" onClick={onOpen} className="btn-outline-light shrink-0 px-3 py-2 text-[9px]">
          Entregar
        </button>
      )}
      {(order.status === 'delivered' || order.status === 'cancelled') && (
        <ChevronRightIcon className="h-4 w-4 shrink-0 text-bone/25" aria-hidden />
      )}
    </li>
  )
}

function OrderModal({ order, onClose, onUpdated }: { order: AdminOrder; onClose: () => void; onUpdated: (before: AdminOrder, updated: AdminOrder) => void }) {
  const { busy, update } = useOrderStatus(onUpdated)
  const [method, setMethod] = useState<CashMethod>('cash')
  const [reference, setReference] = useState('')
  const deliver = () => void update(order, 'delivered', method, reference.trim())

  const footer =
    order.status === 'pending' ? (
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => void update(order, 'ready')} className="btn-brass disabled:opacity-40">
          Marcar listo
        </button>
        <button type="button" disabled={busy} onClick={() => void update(order, 'cancelled')} className="btn-outline-light disabled:opacity-40">
          Cancelar pedido
        </button>
      </div>
    ) : order.status === 'ready' ? (
      <div className="flex flex-wrap items-center gap-2">
        <select value={method} onChange={(e) => setMethod(e.target.value as CashMethod)} className="field-light max-w-[150px] py-2 text-xs" aria-label="Medio de pago">
          {Object.entries(cashMethodLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        {needsReference(method) && (
          <input
            type="text"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && deliver()}
            maxLength={60}
            placeholder={method === 'card' ? 'N.º de autorización' : 'N.º de transferencia'}
            aria-label={method === 'card' ? 'Número de autorización de la tarjeta' : 'Número de transferencia'}
            className="field-light max-w-[190px] py-2 text-xs"
          />
        )}
        <button type="button" disabled={busy} onClick={deliver} className="btn-brass disabled:opacity-40">
          Entregado y cobrado
        </button>
      </div>
    ) : undefined

  return (
    <Modal title={order.customer_name ?? order.code} subtitle={`${order.code} · ${statusLabel[order.status] ?? order.status}`} onClose={onClose} footer={footer}>
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/35">Teléfono</dt>
          <dd className="mt-0.5">{formatPhone(order.customer_phone)}</dd>
        </div>
        {order.customer_email && (
          <div>
            <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/35">Correo</dt>
            <dd className="mt-0.5 break-all">{order.customer_email}</dd>
          </div>
        )}
        <div>
          <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/35">Pedido el</dt>
          <dd className="mt-0.5">{order.created_at ? formatDateTime(order.created_at) : '—'}</dd>
        </div>
        {order.status === 'delivered' && order.payment_method && (
          <div>
            <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/35">Pago</dt>
            <dd className="mt-0.5">
              {paymentLabels[order.payment_method]}
              {order.payment_reference && ` · N.º ${order.payment_reference}`}
            </dd>
          </div>
        )}
      </dl>

      <div className="mt-5 divide-y divide-bone/10 border-y border-bone/10 text-sm">
        {order.items.map((item) => (
          <div key={`${order.code}-${item.name}`} className="flex justify-between gap-3 py-2">
            <span>
              {item.quantity} × {item.name}
            </span>
            <span className="font-mono text-[11px]">{formatMoney(item.line_total_cents)}</span>
          </div>
        ))}
        {!!order.discount_cents && (
          <div className="flex justify-between gap-3 py-2 text-bone/50">
            <span>Descuento{order.coupon_code ? ` (${order.coupon_code})` : ''}</span>
            <span className="font-mono text-[11px]">−{formatMoney(order.discount_cents)}</span>
          </div>
        )}
        <div className="flex justify-between gap-3 py-2 font-semibold">
          <span>Total</span>
          <span className="font-mono text-[12px]">{formatMoney(order.total_cents)}</span>
        </div>
      </div>

      {order.notes && <p className="mt-4 text-xs text-bone/50">Nota: {order.notes}</p>}
      {(order.status === 'delivered' || order.status === 'cancelled') && (
        <p className="mt-4 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/30">Sin acciones pendientes</p>
      )}
    </Modal>
  )
}

/* ------------------------------------------------------------------ */
/* Dashboard                                                           */
/* ------------------------------------------------------------------ */
