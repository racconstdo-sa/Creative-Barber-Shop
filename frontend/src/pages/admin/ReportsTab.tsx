// Admin · ReportsTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import { formatMoney } from '../../lib/format'
import type { AdminReportSummary, CommissionsReport } from '../../types'
import { Card, EmptyState, Field, LoadingRows, SectionHeader } from './ui'
import { ClientsInsights } from './ClientsInsights'

export function ReportsTab() {
  const { toast } = useToast()
  const today = new Date().toLocaleDateString('en-CA')
  const monthStart = today.slice(0, 8) + '01'
  const [from, setFrom] = useState(monthStart)
  const [to, setTo] = useState(today)
  const [data, setData] = useState<AdminReportSummary | null>(null)
  const [commissions, setCommissions] = useState<CommissionsReport | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await api.admin.reportSummary({ date_from: from, date_to: to })
      setData(result)
      // Comisiones: requiere cash.manage o reports.view; si falla, solo se oculta la sección.
      api.admin.commissions(from, to).then(setCommissions).catch(() => setCommissions(null))
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar el reporte.', 'error')
    } finally {
      setLoading(false)
    }
  }, [from, to, toast])

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Reportes y caja"
        description="Resumen por período: citas, ingresos estimados, barberos, servicios y pedidos. Los montos son estimados según registros del sistema."
        action={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void api.admin.exportAppointments({ date_from: from, date_to: to }).catch((e) => toast(e instanceof ApiError ? e.firstError() : 'No pudimos exportar.', 'error'))} className="btn-outline-light">CSV citas</button>
            <button type="button" onClick={() => void api.admin.exportOrders({ date_from: from, date_to: to }).catch((e) => toast(e instanceof ApiError ? e.firstError() : 'No pudimos exportar.', 'error'))} className="btn-outline-light">CSV pedidos</button>
          </div>
        }
      />

      <Card title="Período" description="Elegí el rango para calcular el reporte.">
        <form onSubmit={(e) => { e.preventDefault(); void load() }} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <Field label="Desde" type="date" value={from} onChange={setFrom} />
          <Field label="Hasta" type="date" value={to} onChange={setTo} />
          <div className="flex items-end">
            <button type="submit" className="btn-brass w-full">Generar reporte</button>
          </div>
        </form>
      </Card>

      {loading && !data ? (
        <LoadingRows />
      ) : !data ? (
        <EmptyState text="No pudimos cargar el reporte." />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="border border-bone/15 p-4"><p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Ingresos estimados</p><p className="mt-2 font-display text-2xl font-extrabold">{formatMoney(data.totals.revenue_cents)}</p><p className="mt-1 text-xs text-bone/45">Servicios completados + pedidos listos/entregados</p></div>
            <div className="border border-bone/15 p-4"><p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Citas completadas</p><p className="mt-2 font-display text-2xl font-extrabold">{data.appointments.completed}</p><p className="mt-1 text-xs text-bone/45">De {data.appointments.total} citas · {data.appointments.no_show} no asistió</p></div>
            <div className="border border-bone/15 p-4"><p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Caja servicios</p><p className="mt-2 font-display text-2xl font-extrabold">{formatMoney(data.appointments.revenue_cents)}</p><p className="mt-1 text-xs text-bone/45">{data.appointments.points_awarded} puntos acreditados</p></div>
            <div className="border border-bone/15 p-4"><p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Pedidos</p><p className="mt-2 font-display text-2xl font-extrabold">{formatMoney(data.orders.revenue_cents)}</p><p className="mt-1 text-xs text-bone/45">{data.orders.total} pedidos · {data.orders.delivered} entregados</p></div>
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <ClientsInsights from={from} to={to} />

            {commissions && (
              <Card title="Comisiones y propinas" description="Turnos cobrados en el período. Comisión = % del servicio cobrado guardado al cobrar; la propina va completa al barbero.">
                {commissions.barbers.length === 0 ? (
                  <EmptyState text="No hay turnos cobrados en el período." />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[620px] text-left text-sm">
                      <thead className="font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40">
                        <tr className="border-b border-bone/10">
                          <th className="py-2 pr-2">Barbero</th><th className="py-2 pr-2">Turnos</th><th className="py-2 pr-2">Servicios</th>
                          <th className="py-2 pr-2">Comisión</th><th className="py-2 pr-2">Propinas</th><th className="py-2 pr-2">A pagar</th><th className="py-2">Para el studio</th>
                        </tr>
                      </thead>
                      <tbody>
                        {commissions.barbers.map((row) => (
                          <tr key={row.barber_id} className="border-b border-bone/5">
                            <td className="py-2 pr-2">{row.barber_name} <span className="text-[10px] text-bone/35">({row.current_percent}% hoy)</span></td>
                            <td className="py-2 pr-2">{row.appointments}</td>
                            <td className="py-2 pr-2 font-mono text-[11px]">{formatMoney(row.services_cents)}</td>
                            <td className="py-2 pr-2 font-mono text-[11px]">{formatMoney(row.commission_cents)}</td>
                            <td className="py-2 pr-2 font-mono text-[11px]">{formatMoney(row.tips_cents)}</td>
                            <td className="py-2 pr-2 font-mono text-[11px] text-brass">{formatMoney(row.to_pay_cents)}</td>
                            <td className="py-2 font-mono text-[11px]">{formatMoney(row.shop_share_cents)}</td>
                          </tr>
                        ))}
                        <tr className="font-medium">
                          <td className="py-2 pr-2">Total</td><td />
                          <td className="py-2 pr-2 font-mono text-[11px]">{formatMoney(commissions.totals.services_cents)}</td>
                          <td className="py-2 pr-2 font-mono text-[11px]">{formatMoney(commissions.totals.commission_cents)}</td>
                          <td className="py-2 pr-2 font-mono text-[11px]">{formatMoney(commissions.totals.tips_cents)}</td>
                          <td className="py-2 pr-2 font-mono text-[11px] text-brass">{formatMoney(commissions.totals.to_pay_cents)}</td>
                          <td className="py-2 font-mono text-[11px]">{formatMoney(commissions.totals.shop_share_cents)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            )}

            <Card title="Por barbero" description="Rendimiento en el período seleccionado.">
              {data.by_barber.length === 0 ? <EmptyState text="Sin datos en este período." /> : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="border-b border-bone/10 text-left font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40"><th className="py-2 pr-2">Barbero</th><th className="py-2 pr-2">Citas</th><th className="py-2 pr-2">Completadas</th><th className="py-2 pr-2">No asistió</th><th className="py-2">Ingresos</th></tr></thead>
                    <tbody>
                      {data.by_barber.map((row) => (
                        <tr key={row.barber_id} className="border-b border-bone/5"><td className="py-2 pr-2">{row.barber_name}</td><td className="py-2 pr-2">{row.total}</td><td className="py-2 pr-2">{row.completed}</td><td className="py-2 pr-2">{row.no_show}</td><td className="py-2 font-mono text-[11px]">{formatMoney(row.revenue_cents)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card title="Por servicio" description="Servicios más realizados y su ingreso estimado.">
              {data.by_service.length === 0 ? <EmptyState text="Sin datos en este período." /> : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="border-b border-bone/10 text-left font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40"><th className="py-2 pr-2">Servicio</th><th className="py-2 pr-2">Citas</th><th className="py-2 pr-2">Completadas</th><th className="py-2">Ingresos</th></tr></thead>
                    <tbody>
                      {data.by_service.map((row) => (
                        <tr key={row.service_id} className="border-b border-bone/5"><td className="py-2 pr-2">{row.service_name}</td><td className="py-2 pr-2">{row.total}</td><td className="py-2 pr-2">{row.completed}</td><td className="py-2 font-mono text-[11px]">{formatMoney(row.revenue_cents)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>

          <Card title="Detalle por día" description="Actividad diaria del período.">
            {data.by_day.length === 0 ? <EmptyState text="Sin datos en este período." /> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-bone/10 text-left font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40"><th className="py-2 pr-2">Fecha</th><th className="py-2 pr-2">Citas</th><th className="py-2 pr-2">Completadas</th><th className="py-2">Ingresos</th></tr></thead>
                  <tbody>
                    {data.by_day.map((row) => (
                      <tr key={row.date} className="border-b border-bone/5"><td className="py-2 pr-2 font-mono text-[11px]">{row.date}</td><td className="py-2 pr-2">{row.total}</td><td className="py-2 pr-2">{row.completed}</td><td className="py-2 font-mono text-[11px]">{formatMoney(row.revenue_cents)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {data.inventory && (
            <Card title="Inventario" description="Valuación y alertas de stock bajo.">
              <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className="border border-bone/10 p-3"><p className="font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40">Valor costo</p><p className="mt-1 font-display text-xl font-extrabold">{formatMoney(data.inventory.inventory_cost_cents)}</p></div>
                <div className="border border-bone/10 p-3"><p className="font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40">Valor venta</p><p className="mt-1 font-display text-xl font-extrabold">{formatMoney(data.inventory.inventory_retail_cents)}</p></div>
                <div className="border border-bone/10 p-3"><p className="font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40">Productos activos</p><p className="mt-1 font-display text-xl font-extrabold">{data.inventory.active_products}</p></div>
                <div className="border border-bone/10 p-3"><p className="font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40">Stock bajo</p><p className="mt-1 font-display text-xl font-extrabold text-amber-300">{data.inventory.low_stock_count}</p></div>
              </div>
              {data.inventory.low_stock.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="border-b border-bone/10 text-left font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40"><th className="py-2 pr-2">Producto</th><th className="py-2 pr-2">SKU</th><th className="py-2 pr-2">Stock</th><th className="py-2 pr-2">Reorden</th><th className="py-2">Costo</th></tr></thead>
                    <tbody>{data.inventory.low_stock.map((p) => (<tr key={p.id} className="border-b border-bone/5"><td className="py-2 pr-2">{p.name}</td><td className="py-2 pr-2 font-mono text-[10px] text-bone/45">{p.sku || '—'}</td><td className="py-2 pr-2 text-amber-300">{p.stock}</td><td className="py-2 pr-2">{p.reorder_point}</td><td className="py-2 font-mono text-[11px]">{formatMoney(p.cost_cents)}</td></tr>))}</tbody>
                  </table>
                </div>
              ) : <EmptyState text="No hay productos en stock bajo." />}
            </Card>
          )}
        </>
      )}
    </div>
  )
}
