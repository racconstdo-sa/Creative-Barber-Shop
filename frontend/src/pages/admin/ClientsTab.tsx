// Admin · ClientsTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import { ArrowPathIcon, ChevronRightIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { NoShowBadge } from '../../components/NoShowBadge'
import { api, ApiError } from '../../lib/api'
import { formatDate, formatMoney, statusLabel } from '../../lib/format'
import type { AdminClientDetail } from '../../types'
import { EmptyState, LoadMore, LoadingRows, Modal, ScrollBox, SectionHeader, usePagedList } from './ui'
import { formatPhone } from '../../lib/phone'
import type { SearchFocus } from './AdminSearch'

export function ClientsTab({ focus }: { focus?: SearchFocus | null } = {}) {
  const { toast } = useToast()
  const [search, setSearch] = useState(focus?.q ?? '')
  const [q, setQ] = useState(focus?.q ?? '')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [box, setBox] = useState<HTMLDivElement | null>(null)

  // La búsqueda va al servidor cuando se deja de escribir (antes había que tocar "Buscar").
  useEffect(() => {
    const timer = window.setTimeout(() => setQ(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const fetchPage = useCallback((page: number) => api.admin.clients({ q: q || undefined, page, per_page: 30 }), [q])
  const list = usePagedList(fetchPage, (cause) => toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar los clientes.', 'error'))

  // Llegada desde el buscador global: abre la ficha del cliente o filtra la lista.
  useEffect(() => {
    if (!focus) return
    if (focus.q !== undefined) {
      setSearch(focus.q)
      setQ(focus.q)
    }
    if (focus.id) setSelectedId(focus.id)
  }, [focus])

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Clientes"
        description="Ficha de clientes con historial de citas, pedidos, puntos y canjes."
        action={
          <button type="button" onClick={() => void list.reload()} className="btn-outline-light">
            <ArrowPathIcon className={`h-3.5 w-3.5 ${list.loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        }
      />

      <label className="relative block">
        <span className="sr-only">Buscar cliente</span>
        <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-bone/35" />
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nombre, correo o teléfono" className="field-light pl-9" />
      </label>

      {list.loading ? (
        <LoadingRows />
      ) : list.items.length === 0 ? (
        <EmptyState text={q ? `No hay clientes con «${q}».` : 'No se encontraron clientes.'} />
      ) : (
        <ScrollBox ref={setBox} label="Lista de clientes">
          <ul className="divide-y divide-bone/10">
            {list.items.map((client) => (
              <li key={client.id}>
                <button type="button" onClick={() => setSelectedId(client.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-bone/[0.03]">
                  <span className="grid min-w-0 flex-1 gap-x-4 gap-y-0.5 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] sm:items-center">
                    <span className="min-w-0">
                      <span className="flex items-center truncate font-medium">{client.name}<NoShowBadge count={client.no_show_count} /></span>
                      <span className="block truncate text-xs text-bone/45">{client.email}{client.phone ? ` · ${formatPhone(client.phone)}` : ''}</span>
                    </span>
                    <span className="text-xs text-bone/50">
                      <span className="text-brass/90">{client.points_balance} pts</span> · {client.appointments_count} citas · {client.orders_count} pedidos
                    </span>
                  </span>
                  <ChevronRightIcon className="h-4 w-4 shrink-0 text-bone/25" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          <LoadMore hasMore={list.hasMore} loading={list.loadingMore} onLoad={() => void list.loadMore()} root={box} total={list.total} shown={list.items.length} />
        </ScrollBox>
      )}

      {selectedId !== null && <ClientModal id={selectedId} onClose={() => setSelectedId(null)} />}
    </div>
  )
}

/** Ficha del cliente: saldo, citas, pedidos y puntos, cada lista con su propio scroll. */
function ClientModal({ id, onClose }: { id: number; onClose: () => void }) {
  const { toast } = useToast()
  const [detail, setDetail] = useState<AdminClientDetail | null>(null)

  useEffect(() => {
    let alive = true
    setDetail(null)
    api.admin.client(id).then((result) => alive && setDetail(result)).catch((cause) => {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar el cliente.', 'error')
      onClose()
    })
    return () => { alive = false }
    // onClose cambia en cada render del padre; solo importa el id.
  }, [id, toast])

  const section = 'font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40'
  const list = 'mt-2 max-h-56 divide-y divide-bone/10 overflow-y-auto overscroll-contain border-y border-bone/10'

  return (
    <Modal
      title={detail?.client.name ?? 'Cliente'}
      subtitle={detail ? `${detail.client.email}${detail.client.phone ? ` · ${formatPhone(detail.client.phone)}` : ''}` : 'Cargando…'}
      onClose={onClose}
    >
      {!detail ? <LoadingRows /> : (
        <div className="space-y-5">
          {detail.stats.no_show_blocked && (
            <p className="border border-red-400/40 bg-red-500/10 p-3 text-xs leading-relaxed text-red-200">
              Tiene {detail.stats.no_shows} faltas recientes: no puede reservar en línea. Si alguna fue un error
              (vino pero no se escaneó el QR), cambiá esa cita a completada; el límite se ajusta en Marca y contacto › Reglas y seña.
            </p>
          )}
          <div className="grid grid-cols-3 gap-2">
            <div className="border border-bone/10 p-3"><p className="font-mono text-[9px] uppercase text-bone/40">Saldo</p><p className="mt-1 font-display text-lg font-bold">{detail.client.points_balance} pts</p></div>
            <div className="border border-bone/10 p-3"><p className="font-mono text-[9px] uppercase text-bone/40">Citas</p><p className="mt-1 font-display text-lg font-bold">{detail.stats.completed_appointments}/{detail.stats.appointments}</p><p className="text-[10px] text-bone/35">completadas</p></div>
            <div className="border border-bone/10 p-3"><p className="font-mono text-[9px] uppercase text-bone/40">Gasto</p><p className="mt-1 font-display text-lg font-bold">{formatMoney(detail.stats.total_spent_cents)}</p><p className="text-[10px] text-bone/35">última: {detail.stats.last_visit ?? '—'}</p></div>
          </div>

          <div>
            <p className={section}>Citas recientes</p>
            {detail.appointments.length === 0 ? <p className="mt-2 text-sm text-bone/45">Sin citas.</p> : (
              <div className={list}>
                {detail.appointments.map((appt) => (
                  <div key={appt.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span><span className="font-mono text-[10px] text-bone/40">{formatDate(appt.date)} {appt.start_time}</span> · {appt.service?.name} · {appt.barber?.name}</span>
                    <span className="font-mono text-[10px] uppercase text-bone/50">{statusLabel[appt.status] ?? appt.status} · {formatMoney(appt.price_cents)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <p className={section}>Pedidos</p>
              {detail.orders.length === 0 ? <p className="mt-2 text-sm text-bone/45">Sin pedidos.</p> : (
                <div className={list}>
                  {detail.orders.map((order) => (
                    <div key={order.code} className="flex items-center justify-between gap-2 py-2 text-sm">
                      <span className="font-mono text-[10px] text-bone/40">{order.code}</span>
                      <span className="font-mono text-[10px] uppercase text-bone/50">{statusLabel[order.status] ?? order.status} · {formatMoney(order.total_cents)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <p className={section}>Movimientos de puntos</p>
              {detail.transactions.length === 0 ? <p className="mt-2 text-sm text-bone/45">Sin movimientos.</p> : (
                <div className={list}>
                  {detail.transactions.map((tx) => (
                    <div key={tx.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                      <span className="truncate text-bone/60">{tx.reason}</span>
                      <span className={`font-mono text-[10px] ${tx.points > 0 ? 'text-brass' : 'text-bone/50'}`}>{tx.points > 0 ? `+${tx.points}` : tx.points}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </Modal>
  )
}

/* ------------------------------------------------------------------ */
/* Bitácora de auditoría                                               */
/* ------------------------------------------------------------------ */
