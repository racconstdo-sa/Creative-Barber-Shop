// Admin · Reportes › Clientes: nuevos vs. recurrentes, frecuencia, retención, en riesgo y horarios pedidos.
import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { formatLongDate } from '../../lib/format'
import type { ClientsReport } from '../../types'
import { Card, EmptyState, LoadingRows } from './ui'
import { waLink } from '../../data/site'

const days = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const order = [1, 2, 3, 4, 5, 6, 0]

export function ClientsInsights({ from, to }: { from: string; to: string }) {
  const [data, setData] = useState<ClientsReport | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
    api.admin.clientsReport(from, to).then(setData).catch(() => { setData(null); setFailed(true) })
  }, [from, to])

  // Ahora vive en su propia pestaña: mientras carga o si falla, se dice en vez de quedar en blanco.
  if (failed) return <EmptyState text="No pudimos cargar el reporte de clientes." />
  if (!data) return <LoadingRows />

  const hours = Array.from(new Set(Object.values(data.heatmap).flatMap((row) => Object.keys(row).map(Number)))).sort((a, b) => a - b)
  const max = Math.max(1, ...Object.values(data.heatmap).flatMap((row) => Object.values(row)))

  return (
    <>
      <Card title="Clientes" description="Un cliente es una cuenta o, si reservó como invitado, un teléfono.">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ['Atendidos', data.clients_in_period, 'en el período'],
            ['Nuevos', data.new_clients, 'primera visita'],
            ['Recurrentes', data.returning_clients, 'ya habían venido'],
            ['Vuelven cada', data.avg_return_days ? `${data.avg_return_days} días` : '—', 'promedio, último año'],
          ].map(([label, value, sub]) => (
            <div key={String(label)} className="border border-bone/15 p-3 sm:p-4">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">{label}</p>
              <p className="mt-1.5 font-display text-xl font-extrabold sm:text-2xl">{value}</p>
              <p className="mt-1 text-[11px] text-bone/45">{sub}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-bone/55">
          Retención:{' '}
          {data.retention.percent === null
            ? 'sin datos del período anterior.'
            : `${data.retention.percent}% (${data.retention.returned} de ${data.retention.previous_clients}) de los clientes del período anterior volvieron en este.`}
        </p>
      </Card>

      <Card
        title={`Dejaron de venir (${data.at_risk_total})`}
        description="No vienen hace el doble de su frecuencia habitual (o 60 días si vinieron una vez) y no tienen turno. Buen grupo para una campaña."
      >
        {data.at_risk.length === 0 ? (
          <EmptyState text="Nadie en riesgo. 👌" />
        ) : (
          // Con muchos clientes en riesgo la lista tiene su propio scroll y no estira la pestaña.
          <div className="max-h-[50vh] divide-y divide-bone/10 overflow-y-auto overscroll-contain border-y border-bone/10">
            {data.at_risk.map((c, i) => (
              <div key={`${c.name}-${i}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0">
                  {c.name}
                  <span className="text-bone/40"> · {c.visits} visita(s) · última {formatLongDate(c.last_visit)} (hace {c.days_since} días)
                    {c.usual_every_days ? ` · solía venir cada ${c.usual_every_days} días` : ''}</span>
                </span>
                {waLink(c.phone) && (
                  <a href={waLink(c.phone)} target="_blank" rel="noreferrer" className="btn-outline-light shrink-0 px-3 py-2 text-[9px]">
                    WhatsApp
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title="Días y horas más pedidos" description="Turnos reservados en el período (sin cancelados).">
        {hours.length === 0 ? (
          <EmptyState text="Sin turnos en el período." />
        ) : (
          <div className="overflow-x-auto">
            <table className="text-center text-[10px]">
              <thead>
                <tr>
                  <th className="p-1" />
                  {hours.map((h) => <th key={h} className="p-1 font-mono text-bone/40">{h}h</th>)}
                </tr>
              </thead>
              <tbody>
                {order.map((d) => (
                  <tr key={d}>
                    <th className="p-1 pr-2 text-left font-mono text-bone/50">{days[d]}</th>
                    {hours.map((h) => {
                      const v = data.heatmap[d]?.[h] ?? 0
                      return (
                        <td key={h} className="p-0.5">
                          <div
                            className="flex h-7 w-9 items-center justify-center rounded-sm text-bone"
                            style={{ background: v ? `rgba(198, 166, 100, ${0.15 + (0.85 * v) / max})` : 'rgba(255,255,255,0.03)' }}
                            title={`${days[d]} ${h}:00 · ${v} turno(s)`}
                          >
                            {v || ''}
                          </div>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}
