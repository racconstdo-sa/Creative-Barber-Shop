// Admin · DashboardTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import { ArrowPathIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import { formatDate, formatMoney, statusLabel } from '../../lib/format'
import type { AdminDashboard } from '../../types'
import { Card, EmptyState, LoadingRows, ScrollBox, SectionHeader, Tag, formatLongDateSafe } from './ui'

export function DashboardTab({ onEditProduct }: { onEditProduct?: (productId: number) => void } = {}) {
  const { toast } = useToast()
  const [data, setData] = useState<AdminDashboard | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await api.admin.dashboard()
      setData(result)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar el resumen.', 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    void load()
  }, [load])

  if (loading && !data) return <LoadingRows />
  if (!data) return <EmptyState text="No pudimos cargar el resumen." />

  const k = data.kpis
  const todayCards = [
    { label: 'Citas hoy', value: k.appointments_today.total, sub: `${k.appointments_today.confirmed} confirmadas · ${k.appointments_today.pending} pendientes` },
    { label: 'Completadas hoy', value: k.appointments_today.completed, sub: formatMoney(k.revenue_today_cents) },
    { label: 'No asistió / canceladas', value: `${k.appointments_today.no_show} / ${k.appointments_today.cancelled}`, sub: 'Hoy' },
    { label: 'Pedidos activos', value: k.orders.pending + k.orders.ready, sub: `${k.orders.pending} pendientes · ${k.orders.ready} listos` },
    { label: 'Puntos hoy', value: `+${k.points_awarded_today}`, sub: `Semana: +${k.points_awarded_week} / -${k.points_redeemed_week}` },
    { label: 'Clientes', value: k.clients, sub: `${k.redemptions_pending} canjes pendientes` },
  ]

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Resumen"
        description={`Hoy ${formatLongDateSafe(data.date)} · Semana ${formatDate(data.week.start)} a ${formatDate(data.week.end)}`}
        action={
          <button type="button" onClick={() => void load()} className="btn-outline-light">
            <ArrowPathIcon className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        }
      />

      {/* 2 por fila en celular (antes una cifra por renglón: 6 renglones antes de ver una alerta). */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
        {todayCards.map((card) => (
          <div key={card.label} className="border border-bone/15 bg-white/[0.02] p-3 sm:p-4">
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">{card.label}</p>
            <p className="mt-1.5 font-display text-xl font-extrabold sm:text-2xl">{card.value}</p>
            <p className="mt-1 text-[11px] leading-snug text-bone/45">{card.sub}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Alertas operativas" description="Cosas que conviene atender pronto.">
          <div className="space-y-5">
            <div>
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-brass">
                Stock bajo (en o bajo su punto de reorden)
              </p>
              {data.alerts.low_stock.length === 0 ? (
                <p className="mt-2 text-sm text-bone/45">Sin alertas de inventario.</p>
              ) : (
                <ScrollBox size="sm" label="Productos con stock bajo" className="mt-2 divide-y divide-bone/10">
                  {data.alerts.low_stock.map((product) => (
                    <div key={product.id} className="flex items-center justify-between p-2.5 text-sm">
                      <span>{product.name}</span>
                      <span className={`font-mono text-[10px] uppercase ${product.stock === 0 ? 'text-red-300' : 'text-brass'}`}>
                        Stock {product.stock}{product.reorder_point ? ` · mín. ${product.reorder_point}` : ''}
                      </span>
                    </div>
                  ))}
                </ScrollBox>
              )}
            </div>

            {(data.alerts.price_alerts?.length ?? 0) > 0 && (
              <div>
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-red-300">Precio de venta por debajo del costo</p>
                <div className="mt-2 max-h-72 space-y-2 overflow-y-auto overscroll-contain">
                  {data.alerts.price_alerts!.map((product) => (
                    <div key={product.id} className="flex flex-wrap items-center justify-between gap-2 border border-red-400/30 bg-red-500/[0.05] p-2.5 text-sm">
                      <span>
                        {product.name}
                        <span className="ml-2 font-mono text-[10px] text-bone/50">
                          venta {formatMoney(product.price_cents)} · costo <span className="text-red-300">{formatMoney(product.cost_cents || 0)}</span>
                        </span>
                      </span>
                      {onEditProduct && (
                        <button
                          type="button"
                          onClick={() => onEditProduct(product.id)}
                          className="border border-brass/50 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.12em] text-brass hover:bg-brass hover:text-ink"
                        >
                          Modificar precio
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-brass">Pedidos pendientes/listos</p>
              {data.alerts.pending_orders.length === 0 ? (
                <p className="mt-2 text-sm text-bone/45">No hay pedidos por atender.</p>
              ) : (
                <ScrollBox size="sm" label="Pedidos por atender" className="mt-2 divide-y divide-bone/10">
                  {data.alerts.pending_orders.map((order) => (
                    <div key={order.code} className="flex items-center justify-between gap-3 p-2.5 text-sm">
                      <span>
                        <span className="font-mono text-[10px] text-bone/40">{order.code}</span> {order.customer_name}
                      </span>
                      <span className="font-mono text-[10px] uppercase text-bone/50">
                        {statusLabel[order.status] ?? order.status} · {formatMoney(order.total_cents)}{order.discount_cents ? ` (-${formatMoney(order.discount_cents)})` : ""}
                      </span>
                    </div>
                  ))}
                </ScrollBox>
              )}
            </div>

            <div className="border-t border-bone/10 pt-4">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Semana</p>
              <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
                <div className="border border-bone/10 p-2.5"><span className="text-bone/45">Citas:</span> {k.appointments_week.total}</div>
                <div className="border border-bone/10 p-2.5"><span className="text-bone/45">Completadas:</span> {k.appointments_week.completed}</div>
                <div className="border border-bone/10 p-2.5"><span className="text-bone/45">No asistió:</span> {k.appointments_week.no_show}</div>
                <div className="border border-bone/10 p-2.5"><span className="text-bone/45">Caja semana:</span> {formatMoney(k.revenue_week_cents)}</div>
              </div>
            </div>
          </div>
        </Card>

        <div className="space-y-5">
          <Card title="Próximas citas de hoy" description="Pendientes y confirmadas.">
            {data.today.upcoming.length === 0 ? (
              <EmptyState text="No hay citas próximas para hoy." />
            ) : (
              <ScrollBox size="sm" label="Próximas citas de hoy" className="divide-y divide-bone/10">
                {data.today.upcoming.map((appt) => (
                  <div key={appt.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        <span className="font-mono text-[10px] text-bone/40">{appt.start_time}</span> {appt.customer_name}
                      </p>
                      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-bone/35">
                        {appt.code} · {appt.service?.name} · {appt.barber?.name}
                      </p>
                    </div>
                    <Tag tone={appt.status === 'confirmed' ? 'brass' : 'muted'}>{statusLabel[appt.status] ?? appt.status}</Tag>
                  </div>
                ))}
              </ScrollBox>
            )}
          </Card>

          <Card title="Check-ins recientes (hoy)" description="Citas validadas y puntos acreditados.">
            {data.today.recent_checkins.length === 0 ? (
              <EmptyState text="Aún no hay check-ins hoy." />
            ) : (
              <ScrollBox size="sm" label="Check-ins recientes" className="divide-y divide-bone/10">
                {data.today.recent_checkins.map((appt) => (
                  <div key={appt.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5">
                    <div>
                      <p className="text-sm font-medium">{appt.customer_name}</p>
                      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-bone/35">
                        {appt.code} · {appt.service?.name}
                      </p>
                    </div>
                    <span className="font-mono text-[10px] uppercase text-brass">+{appt.points_awarded} pts</span>
                  </div>
                ))}
              </ScrollBox>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}
