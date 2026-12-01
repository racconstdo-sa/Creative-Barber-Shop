// Admin · Reportes › Clientes: nuevos vs. recurrentes, frecuencia, retención, en riesgo y horarios pedidos.
import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { formatLongDate } from '../../lib/format'
import type { ClientsReport } from '../../types'
import { Card, EmptyState } from './ui'

const days = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const order = [1, 2, 3, 4, 5, 6, 0]

export function ClientsInsights({ from, to }: { from: string; to: string }) {
  const [data, setData] = useState<ClientsReport | null>(null)

  useEffect(() => {
    api.admin.clientsReport(from, to).then(setData).catch(() => setData(null))
  }, [from, to])

  if (!data) return null

  const hours = Array.from(new Set(Object.values(data.heatmap).flatMap((row) => Object.keys(row).map(Number)))).sort((a, b) => a - b)
  const max = Math.max(1, ...Object.values(data.heatmap).flatMap((row) => Object.values(row)))

  return (
    <>
      <Card title="Clientes" description="Un cliente es una cuenta o, si reservó como invitado, un teléfono.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['Atendidos', data.clients_in_period, 'en el período'],
            ['Nuevos', data.new_clients, 'primera visita'],
            ['Recurrentes', data.returning_clients, 'ya habían venido'],
            ['Vuelven cada', data.avg_return_days ? `${data.avg_return_days} días` : '—', 'promedio, último año'],
          ].map(([label, value, sub]) => (
            <div key={String(label)} className="border border-bone/15 p-4">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">{label}</p>
              <p className="mt-2 font-display text-2xl font-extrabold">{value}</p>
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
          <div className="divide-y divide-bone/10 border-y border-bone/10">
            {data.at_risk.map((c, i) => (
              <div key={`${c.name}-${i}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>
                  {c.name}
                  <span className="text-bone/40"> · {c.visits} visita(s) · última {formatLongDate(c.last_visit)} (hace {c.days_since} días)
                    {c.usual_every_days ? ` · solía venir cada ${c.usual_every_days} días` : ''}</span>
                </span>
                {c.phone && (
                  <a href={`https://wa.me/${c.phone.replace(/\D+/g, '').replace(/^(\d{8})$/, '502$1')}`} target="_blank" rel="noreferrer" className="btn-outline-light text-[9px]">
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
