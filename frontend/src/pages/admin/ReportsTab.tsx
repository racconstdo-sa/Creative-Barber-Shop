// Admin · ReportsTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowPathIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import { formatDate, formatMoney } from '../../lib/format'
import type { AdminReportSummary, CommissionsReport } from '../../types'
import { EmptyState, Field, LoadingRows, ScrollBox, SectionHeader, SubTabs, useRememberedTab } from './ui'
import { ClientsInsights } from './ClientsInsights'

const reportSections = [
  { key: 'commissions', label: 'Comisiones' },
  { key: 'barbers', label: 'Por barbero' },
  { key: 'services', label: 'Por servicio' },
  { key: 'days', label: 'Por día' },
  { key: 'clients', label: 'Clientes' },
  { key: 'inventory', label: 'Inventario' },
] as const
type ReportSection = (typeof reportSections)[number]['key']
const reportSectionKeys = reportSections.map((t) => t.key)

const iso = (d: Date) => d.toLocaleDateString('en-CA')

/** Atajos de período más usados. */
function presets(): { key: string; label: string; from: string; to: string }[] {
  const now = new Date()
  const today = iso(now)
  const week = new Date(now)
  week.setDate(now.getDate() - 6)
  const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const prevEnd = new Date(now.getFullYear(), now.getMonth(), 0)
  return [
    { key: 'today', label: 'Hoy', from: today, to: today },
    { key: 'week', label: '7 días', from: iso(week), to: today },
    { key: 'month', label: 'Este mes', from: today.slice(0, 8) + '01', to: today },
    { key: 'prev', label: 'Mes anterior', from: iso(prevStart), to: iso(prevEnd) },
  ]
}

/** Tabla con encabezado fijo dentro de un recuadro con scroll propio. */
function ReportTable({ label, head, children, minWidth }: { label: string; head: string[]; children: ReactNode; minWidth?: number }) {
  return (
    <ScrollBox label={label}>
      <table className="w-full text-left text-sm" style={minWidth ? { minWidth } : undefined}>
        <thead className="sticky top-0 bg-ink font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40">
          <tr className="border-b border-bone/10">
            {head.map((h, i) => <th key={h} className={`py-2 pr-3 ${i === 0 ? 'pl-3' : ''}`}>{h}</th>)}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </ScrollBox>
  )
}

const td = 'py-2 pr-3'
const money = 'py-2 pr-3 font-mono text-[11px]'

export function ReportsTab() {
  const { toast } = useToast()
  const initial = presets()[2]
  const [from, setFrom] = useState(initial.from)
  const [to, setTo] = useState(initial.to)
  // Botón elegido: dos atajos pueden dar el mismo rango (el día 7, «7 días» = «Este mes»).
  const [chosen, setChosen] = useState<string>(initial.key)
  const [data, setData] = useState<AdminReportSummary | null>(null)
  const [commissions, setCommissions] = useState<CommissionsReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [section, setSection] = useRememberedTab<ReportSection>('reports', reportSectionKeys)

  // El reporte se recalcula solo al cambiar el período (sin botón "Generar").
  const load = useCallback(async () => {
    if (!from || !to || from > to) return
    setLoading(true)
    try {
      const result = await api.admin.reportSummary({ date_from: from, date_to: to })
      setData(result)
      // Comisiones: requiere cash.manage o reports.view; si falla, solo se oculta la pestaña.
      api.admin.commissions(from, to).then(setCommissions).catch(() => setCommissions(null))
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar el reporte.', 'error')
    } finally {
      setLoading(false)
    }
  }, [from, to, toast])

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 250)
    return () => window.clearTimeout(timer)
  }, [load])

  const available = reportSections.filter((t) => (t.key !== 'commissions' || commissions) && (t.key !== 'inventory' || data?.inventory))
  const active = available.some((t) => t.key === section) ? section : (available.find((t) => t.key !== 'commissions')?.key ?? 'barbers')
  const matching = presets().filter((p) => p.from === from && p.to === to)
  const preset = (matching.find((p) => p.key === chosen) ?? matching[0])?.key

  const exportCsv = (kind: 'appointments' | 'orders') =>
    void (kind === 'appointments' ? api.admin.exportAppointments({ date_from: from, date_to: to }) : api.admin.exportOrders({ date_from: from, date_to: to }))
      .catch((e) => toast(e instanceof ApiError ? e.firstError() : 'No pudimos exportar.', 'error'))

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Reportes y caja"
        description="Resumen por período: citas, ingresos estimados, barberos, servicios y pedidos. Los montos son estimados según registros del sistema."
        action={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => exportCsv('appointments')} className="btn-outline-light">CSV citas</button>
            <button type="button" onClick={() => exportCsv('orders')} className="btn-outline-light">CSV pedidos</button>
          </div>
        }
      />

      <div className="space-y-3 border border-bone/15 bg-white/[0.02] p-4">
        <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1" role="group" aria-label="Período rápido">
          {presets().map((p) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={preset === p.key}
              onClick={() => { setFrom(p.from); setTo(p.to); setChosen(p.key) }}
              className={`shrink-0 border px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] transition-colors ${preset === p.key ? 'border-brass bg-brass/10 text-brass' : 'border-bone/15 text-bone/50 hover:border-bone/40 hover:text-bone'}`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:max-w-md">
          <Field label="Desde" type="date" value={from} onChange={setFrom} />
          <Field label="Hasta" type="date" value={to} onChange={setTo} />
        </div>
        {from > to && <p className="text-xs text-red-300">La fecha «desde» es posterior a «hasta».</p>}
        <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.14em] text-bone/35">
          {loading && <ArrowPathIcon className="h-3 w-3 animate-spin" />}
          {formatDate(from)} → {formatDate(to)}
        </p>
      </div>

      {loading && !data ? (
        <LoadingRows />
      ) : !data ? (
        <EmptyState text="No pudimos cargar el reporte." />
      ) : (
        <>
          <div className={`grid grid-cols-2 gap-3 xl:grid-cols-4 ${loading ? 'opacity-60' : ''}`}>
            {[
              ['Ingresos estimados', formatMoney(data.totals.revenue_cents), 'Servicios completados + pedidos entregados'],
              ['Citas completadas', String(data.appointments.completed), `De ${data.appointments.total} citas · ${data.appointments.no_show} no asistió`],
              ['Caja servicios', formatMoney(data.appointments.revenue_cents), `${data.appointments.points_awarded} puntos acreditados`],
              ['Pedidos', formatMoney(data.orders.revenue_cents), `${data.orders.total} pedidos · ${data.orders.delivered} entregados${data.orders.to_collect_cents ? ` · ${formatMoney(data.orders.to_collect_cents)} por cobrar` : ''}`],
            ].map(([label, value, hint]) => (
              <div key={label} className="border border-bone/15 p-3 sm:p-4">
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">{label}</p>
                <p className="mt-1.5 font-display text-xl font-extrabold sm:text-2xl">{value}</p>
                <p className="mt-1 text-[11px] leading-snug text-bone/45">{hint}</p>
              </div>
            ))}
          </div>

          <SubTabs label="Secciones del reporte" value={active} onChange={setSection} tabs={available.map((t) => ({ key: t.key, label: t.label }))} />

          {active === 'commissions' && commissions && (
            <>
              <p className="text-xs text-bone/45">Turnos cobrados en el período. Comisión = % del servicio cobrado guardado al cobrar; la propina va completa al barbero.</p>
              {commissions.barbers.length === 0 ? (
                <EmptyState text="No hay turnos cobrados en el período." />
              ) : (
                <ReportTable label="Comisiones y propinas" minWidth={640} head={['Barbero', 'Turnos', 'Servicios', 'Comisión', 'Propinas', 'A pagar', 'Para el studio']}>
                  {commissions.barbers.map((row) => (
                    <tr key={row.barber_id} className="border-b border-bone/5">
                      <td className={`${td} pl-3`}>{row.barber_name} <span className="text-[10px] text-bone/35">({row.current_percent}% hoy)</span></td>
                      <td className={td}>{row.appointments}</td>
                      <td className={money}>{formatMoney(row.services_cents)}</td>
                      <td className={money}>{formatMoney(row.commission_cents)}</td>
                      <td className={money}>{formatMoney(row.tips_cents)}</td>
                      <td className={`${money} text-brass`}>{formatMoney(row.to_pay_cents)}</td>
                      <td className={money}>{formatMoney(row.shop_share_cents)}</td>
                    </tr>
                  ))}
                  <tr className="font-medium">
                    <td className={`${td} pl-3`}>Total</td><td />
                    <td className={money}>{formatMoney(commissions.totals.services_cents)}</td>
                    <td className={money}>{formatMoney(commissions.totals.commission_cents)}</td>
                    <td className={money}>{formatMoney(commissions.totals.tips_cents)}</td>
                    <td className={`${money} text-brass`}>{formatMoney(commissions.totals.to_pay_cents)}</td>
                    <td className={money}>{formatMoney(commissions.totals.shop_share_cents)}</td>
                  </tr>
                </ReportTable>
              )}
            </>
          )}

          {active === 'barbers' && (data.by_barber.length === 0 ? <EmptyState text="Sin datos en este período." /> : (
            <ReportTable label="Rendimiento por barbero" head={['Barbero', 'Citas', 'Completadas', 'No asistió', 'Ingresos']}>
              {data.by_barber.map((row) => (
                <tr key={row.barber_id} className="border-b border-bone/5"><td className={`${td} pl-3`}>{row.barber_name}</td><td className={td}>{row.total}</td><td className={td}>{row.completed}</td><td className={td}>{row.no_show}</td><td className={money}>{formatMoney(row.revenue_cents)}</td></tr>
              ))}
            </ReportTable>
          ))}

          {active === 'services' && (data.by_service.length === 0 ? <EmptyState text="Sin datos en este período." /> : (
            <ReportTable label="Servicios más realizados" head={['Servicio', 'Citas', 'Completadas', 'Ingresos']}>
              {data.by_service.map((row) => (
                <tr key={row.service_id} className="border-b border-bone/5"><td className={`${td} pl-3`}>{row.service_name}</td><td className={td}>{row.total}</td><td className={td}>{row.completed}</td><td className={money}>{formatMoney(row.revenue_cents)}</td></tr>
              ))}
            </ReportTable>
          ))}

          {active === 'days' && (data.by_day.length === 0 ? <EmptyState text="Sin datos en este período." /> : (
            <ReportTable label="Actividad por día" head={['Fecha', 'Citas', 'Completadas', 'Ingresos']}>
              {data.by_day.map((row) => (
                <tr key={row.date} className="border-b border-bone/5"><td className={`${td} pl-3 font-mono text-[11px]`}>{formatDate(row.date)}</td><td className={td}>{row.total}</td><td className={td}>{row.completed}</td><td className={money}>{formatMoney(row.revenue_cents)}</td></tr>
              ))}
            </ReportTable>
          ))}

          {active === 'clients' && <div className="space-y-5"><ClientsInsights from={from} to={to} /></div>}

          {active === 'inventory' && data.inventory && (
            <>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                {[
                  ['Valor costo', formatMoney(data.inventory.inventory_cost_cents), ''],
                  ['Valor venta', formatMoney(data.inventory.inventory_retail_cents), ''],
                  ['Productos activos', String(data.inventory.active_products), ''],
                  ['Stock bajo', String(data.inventory.low_stock_count), 'text-amber-300'],
                ].map(([label, value, tone]) => (
                  <div key={label} className="border border-bone/10 p-3">
                    <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40">{label}</p>
                    <p className={`mt-1 font-display text-xl font-extrabold ${tone}`}>{value}</p>
                  </div>
                ))}
              </div>
              {data.inventory.low_stock.length > 0 ? (
                <ReportTable label="Productos con stock bajo" head={['Producto', 'SKU', 'Stock', 'Mínimo', 'Costo']}>
                  {data.inventory.low_stock.map((p) => (
                    <tr key={p.id} className="border-b border-bone/5"><td className={`${td} pl-3`}>{p.name}</td><td className={`${td} font-mono text-[10px] text-bone/45`}>{p.sku || '—'}</td><td className={`${td} text-amber-300`}>{p.stock}</td><td className={td}>{p.reorder_point}</td><td className={money}>{formatMoney(p.cost_cents)}</td></tr>
                  ))}
                </ReportTable>
              ) : <EmptyState text="No hay productos en stock bajo." />}
            </>
          )}
        </>
      )}
    </div>
  )
}
