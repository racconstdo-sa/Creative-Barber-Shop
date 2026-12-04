// Admin · ClientsTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowPathIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { NoShowBadge } from '../../components/NoShowBadge'
import { api, ApiError } from '../../lib/api'
import { formatDate, formatMoney, statusLabel } from '../../lib/format'
import type { AdminClient, AdminClientDetail } from '../../types'
import { Card, EmptyState, LoadingRows, SectionHeader } from './ui'
import { formatPhone } from '../../lib/phone'
import type { SearchFocus } from './AdminSearch'

export function ClientsTab({ focus }: { focus?: SearchFocus | null } = {}) {
  const { toast } = useToast()
  const [items, setItems] = useState<AdminClient[]>([])
  const [meta, setMeta] = useState({ current_page: 1, last_page: 1, per_page: 30, total: 0 })
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [detail, setDetail] = useState<AdminClientDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  const load = useCallback(async (nextPage = page, query = q) => {
    setLoading(true)
    try {
      const result = await api.admin.clients({ q: query || undefined, page: nextPage, per_page: 20 })
      setItems(result.data)
      setMeta(result.meta)
      setPage(nextPage)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar los clientes.', 'error')
    } finally {
      setLoading(false)
    }
  }, [page, q, toast])

  useEffect(() => {
    void load(1, '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const open = async (id: number) => {
    setSelectedId(id)
    setDetailLoading(true)
    try {
      const result = await api.admin.client(id)
      setDetail(result)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar el cliente.', 'error')
      setSelectedId(null)
    } finally {
      setDetailLoading(false)
    }
  }

  // Llegada desde el buscador global: abre el cliente o filtra la lista.
  useEffect(() => {
    if (!focus) return
    if (focus.q !== undefined) {
      setQ(focus.q)
      void load(1, focus.q)
    }
    if (focus.id) void open(focus.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus])

  const search = (event: FormEvent) => {
    event.preventDefault()
    void load(1, q)
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Clientes"
        description="Ficha de clientes con historial de citas, pedidos, puntos y canjes."
        action={
          <button type="button" onClick={() => void load(page, q)} className="btn-outline-light">
            <ArrowPathIcon className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[380px_1fr]">
        <div className="space-y-4">
          <Card title="Buscar" description="Nombre, correo o teléfono.">
            <form onSubmit={search} className="flex gap-2">
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar cliente…"
                className="w-full border border-bone/15 bg-ink px-3 py-2 text-sm text-bone focus:border-brass focus:outline-none"
              />
              <button type="submit" className="btn-brass shrink-0">Buscar</button>
            </form>
          </Card>

          {loading ? (
            <LoadingRows />
          ) : items.length === 0 ? (
            <EmptyState text="No se encontraron clientes." />
          ) : (
            <div className="space-y-2">
              {items.map((client) => (
                <button
                  key={client.id}
                  type="button"
                  onClick={() => void open(client.id)}
                  className={`w-full border p-3 text-left transition-colors ${selectedId === client.id ? 'border-brass bg-brass/10' : 'border-bone/12 bg-white/[0.02] hover:border-bone/30'}`}
                >
                  <p className="font-display font-semibold">{client.name}</p>
                  <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-bone/40">
                    {client.email} {client.phone ? `· ${formatPhone(client.phone)}` : ''}
                  </p>
                  <p className="mt-1 text-xs text-bone/45">
                    {client.points_balance} pts · {client.appointments_count} citas · {client.orders_count} pedidos
                    <NoShowBadge count={client.no_show_count} />
                  </p>
                </button>
              ))}
              {meta.last_page > 1 && (
                <div className="flex items-center justify-between p-2 text-xs text-bone/45">
                  <span>{meta.current_page}/{meta.last_page}</span>
                  <div className="flex gap-2">
                    <button type="button" disabled={page <= 1} onClick={() => void load(page - 1, q)} className="btn-outline-light text-[9px] disabled:opacity-30">Ant.</button>
                    <button type="button" disabled={page >= meta.last_page} onClick={() => void load(page + 1, q)} className="btn-outline-light text-[9px] disabled:opacity-30">Sig.</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div>
          {!selectedId ? (
            <Card title="Detalle" description="Seleccioná un cliente para ver su ficha.">
              <EmptyState text="Elegí un cliente de la lista." />
            </Card>
          ) : detailLoading || !detail ? (
            <LoadingRows />
          ) : (
            <div className="space-y-4">
              <Card title={detail.client.name} description={`${detail.client.email}${detail.client.phone ? ` · ${formatPhone(detail.client.phone)}` : ''}`}>
                {detail.stats.no_show_blocked && (
                  <p className="mb-3 border border-red-400/40 bg-red-500/10 p-3 text-xs leading-relaxed text-red-200">
                    Tiene {detail.stats.no_shows} faltas recientes: no puede reservar en línea. Si alguna fue un error
                    (vino pero no se escaneó el QR), cambiá esa cita a completada; el límite se ajusta en Configuración.
                  </p>
                )}
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="border border-bone/10 p-3"><p className="font-mono text-[9px] uppercase text-bone/40">Saldo</p><p className="mt-1 font-display text-xl font-bold">{detail.client.points_balance} pts</p></div>
                  <div className="border border-bone/10 p-3"><p className="font-mono text-[9px] uppercase text-bone/40">Citas</p><p className="mt-1 font-display text-xl font-bold">{detail.stats.completed_appointments}/{detail.stats.appointments}</p><p className="text-[10px] text-bone/35">Completadas / total</p></div>
                  <div className="border border-bone/10 p-3"><p className="font-mono text-[9px] uppercase text-bone/40">Gasto total</p><p className="mt-1 font-display text-xl font-bold">{formatMoney(detail.stats.total_spent_cents)}</p><p className="text-[10px] text-bone/35">Última visita: {detail.stats.last_visit ?? '—'}</p></div>
                </div>
              </Card>

              <Card title="Citas recientes" description="Historial de turnos del cliente.">
                {detail.appointments.length === 0 ? <p className="text-sm text-bone/45">Sin citas.</p> : (
                  <div className="space-y-2">
                    {detail.appointments.slice(0, 10).map((appt) => (
                      <div key={appt.id} className="flex flex-wrap items-center justify-between gap-2 border border-bone/10 p-2.5 text-sm">
                        <span><span className="font-mono text-[10px] text-bone/40">{formatDate(appt.date)} {appt.start_time}</span> · {appt.service?.name} · {appt.barber?.name}</span>
                        <span className="font-mono text-[10px] uppercase text-bone/50">{statusLabel[appt.status] ?? appt.status} · {formatMoney(appt.price_cents)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card title="Pedidos" description="Compras en tienda.">
                  {detail.orders.length === 0 ? <p className="text-sm text-bone/45">Sin pedidos.</p> : (
                    <div className="space-y-2">
                      {detail.orders.slice(0, 8).map((order) => (
                        <div key={order.code} className="flex items-center justify-between border border-bone/10 p-2.5 text-sm">
                          <span className="font-mono text-[10px] text-bone/40">{order.code}</span>
                          <span className="font-mono text-[10px] uppercase text-bone/50">{statusLabel[order.status] ?? order.status} · {formatMoney(order.total_cents)}{order.discount_cents ? ` (-${formatMoney(order.discount_cents)})` : ""}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                <Card title="Movimientos de puntos" description="Últimas transacciones y canjes.">
                  {detail.transactions.length === 0 ? <p className="text-sm text-bone/45">Sin movimientos.</p> : (
                    <div className="space-y-2">
                      {detail.transactions.slice(0, 8).map((tx) => (
                        <div key={tx.id} className="flex items-center justify-between border border-bone/10 p-2.5 text-sm">
                          <span className="truncate pr-2 text-bone/60">{tx.reason}</span>
                          <span className={`font-mono text-[10px] ${tx.points > 0 ? 'text-brass' : 'text-bone/50'}`}>{tx.points > 0 ? `+${tx.points}` : tx.points}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Bitácora de auditoría                                               */
/* ------------------------------------------------------------------ */
