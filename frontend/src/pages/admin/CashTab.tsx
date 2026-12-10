// Admin · Caja del día: cobros por medio de pago, propinas y comisiones por barbero,
// turnos completados sin cobrar y cierre de caja (efectivo esperado vs. contado).
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import { formatClock, formatDate, formatDateTime, formatMoney, paymentLabels, todayISO } from '../../lib/format'
import type { AdminBarber, CashMethod, CashSummary, PaymentMethod } from '../../types'
import { Card, EmptyState, Field, LoadingRows, Modal, ScrollBox, SectionHeader, Select, TextArea } from './ui'

const toCents = (value: string) => Math.max(0, Math.round((Number(value.replace(',', '.')) || 0) * 100))

export function CashTab() {
  const { toast } = useToast()
  const [date, setDate] = useState(todayISO())
  const [barberId, setBarberId] = useState('')
  const [barbers, setBarbers] = useState<AdminBarber[]>([])
  const [data, setData] = useState<CashSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [counted, setCounted] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [paying, setPaying] = useState<Record<number, { method: PaymentMethod; amount: string; tip: string; gift: string; ref: string }>>({})
  // Turno sin cobrar abierto en la ventana de cobro.
  const [charging, setCharging] = useState<number | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setData(await api.admin.cash({ date, barber_id: barberId ? Number(barberId) : undefined }))
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar la caja.', 'error')
    } finally {
      setLoading(false)
    }
  }, [date, barberId, toast])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    // El listado de barberos requiere catalog.manage; sin ese permiso no se filtra.
    api.admin.barbers().then((res) => setBarbers(res.data)).catch(() => setBarbers([]))
  }, [])

  const close = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    try {
      const res = await api.admin.closeCash({
        date,
        counted_cash_cents: toCents(counted),
        barber_id: barberId ? Number(barberId) : null,
        notes: notes || undefined,
      })
      toast(res.message, res.closing.difference_cents === 0 ? 'success' : 'info')
      setCounted('')
      setNotes('')
      await load()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cerrar la caja.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const pay = async (id: number, priceCents: number) => {
    const draft = paying[id] ?? { method: 'cash' as PaymentMethod, amount: (priceCents / 100).toFixed(2), tip: '', gift: '', ref: '' }
    setBusy(true)
    try {
      const res = await api.admin.payAppointment(id, {
        payment_method: draft.method,
        // Con paquete el monto lo pone el sistema (valor de la sesión).
        paid_cents: draft.method === 'package' ? undefined : toCents(draft.amount),
        tip_cents: toCents(draft.tip),
        gift_code: draft.method === 'gift_card' ? draft.gift : undefined,
        payment_reference: draft.method === 'card' || draft.method === 'transfer' ? draft.ref.trim() : undefined,
      })
      toast(res.message)
      setPaying((p) => {
        const next = { ...p }
        delete next[id]
        return next
      })
      setCharging(null)
      await load()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos registrar el cobro.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const expected = data?.totals.expected_cash_cents ?? 0
  const diff = counted ? toCents(counted) - expected : null
  // La caja se cierra una sola vez por día (y alcance: todo el studio o un barbero).
  const closedToday = data?.closings.find((c) => (c.barber_id ?? null) === (barberId ? Number(barberId) : null)) ?? null

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Caja"
        description="Lo cobrado en el día por medio de pago, propinas y comisiones de cada barbero. Al final del día contá el efectivo y cerrá la caja."
      />

      <div className="grid grid-cols-2 gap-3 sm:max-w-lg">
        <Field label="Fecha" type="date" value={date} onChange={setDate} />
        {barbers.length > 0 && (
          <Select
            label="Barbero"
            value={barberId}
            onChange={setBarberId}
            options={[['', 'Todo el studio'], ...barbers.map((b): [string, string] => [String(b.id), b.name])]}
          />
        )}
      </div>

      {loading || !data ? (
        <LoadingRows />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {(Object.keys(data.methods) as CashMethod[]).map((method) => {
              const m = data.methods[method]
              return (
                <div key={method} className="border border-bone/15 p-3 sm:p-4">
                  <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">{m.label}</p>
                  <p className="mt-1.5 font-display text-xl font-extrabold sm:text-2xl">{formatMoney(m.total_cents)}</p>
                  <p className="mt-1 text-[11px] leading-snug text-bone/45">
                    Servicios {formatMoney(m.services_cents)} · Propinas {formatMoney(m.tips_cents)}
                    {m.shop_cents ? ` · Tienda ${formatMoney(m.shop_cents)}` : ''}
                    {m.prepaid_sales_cents ? ` · Paquetes/regalos ${formatMoney(m.prepaid_sales_cents)}` : ''}
                  </p>
                </div>
              )
            })}
            <div className="border border-brass/40 bg-brass/[0.06] p-3 sm:p-4">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-brass">Total del día</p>
              <p className="mt-1.5 font-display text-xl font-extrabold sm:text-2xl">{formatMoney(data.totals.total_cents)}</p>
              <p className="mt-1 text-[11px] leading-snug text-bone/45">
                {data.totals.paid_appointments} cobrados · {data.totals.unpaid_appointments} sin cobrar
                {data.totals.prepaid_used_cents ? ` · ${formatMoney(data.totals.prepaid_used_cents)} con prepagos` : ''}
              </p>
            </div>
          </div>

          <Card title="Por barbero" description="Comisión = % del servicio cobrado (configurado en Equipo). La propina es completa para el barbero.">
            {data.barbers.length === 0 ? (
              <EmptyState text="Todavía no hay turnos cobrados en este día." />
            ) : (
              <ScrollBox size="sm" label="Comisiones por barbero">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="sticky top-0 bg-ink font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40">
                    <tr className="border-b border-bone/10">
                      <th className="py-2 pr-2">Barbero</th><th className="py-2 pr-2">Turnos</th><th className="py-2 pr-2">Servicios</th>
                      <th className="py-2 pr-2">Comisión</th><th className="py-2 pr-2">Propinas</th><th className="py-2">A pagar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.barbers.map((row) => (
                      <tr key={row.barber_id} className="border-b border-bone/5">
                        <td className="py-2 pr-2">{row.barber_name}</td>
                        <td className="py-2 pr-2">{row.appointments}</td>
                        <td className="py-2 pr-2 font-mono text-[11px]">{formatMoney(row.services_cents)}</td>
                        <td className="py-2 pr-2 font-mono text-[11px]">{formatMoney(row.commission_cents)}</td>
                        <td className="py-2 pr-2 font-mono text-[11px]">{formatMoney(row.tips_cents)}</td>
                        <td className="py-2 font-mono text-[11px] text-brass">{formatMoney(row.to_pay_cents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollBox>
            )}
          </Card>

          <Card title={`Completados sin cobrar (${data.unpaid.length})`} description="Turnos validados a los que todavía no se les registró el pago.">
            {data.unpaid.length === 0 ? (
              <EmptyState text="Todo cobrado." />
            ) : (
              <ScrollBox size="sm" label="Turnos sin cobrar" className="divide-y divide-bone/10">
                {data.unpaid.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{a.customer_name}</p>
                      <p className="truncate font-mono text-[10px] uppercase tracking-[0.12em] text-bone/40">
                        {a.start_time} · {a.barber_name ?? '—'} · {a.service_name ?? '—'} · {formatMoney(a.price_cents)}
                      </p>
                    </div>
                    <button type="button" onClick={() => setCharging(a.id)} className="btn-brass shrink-0 px-3 py-2 text-[9px]">
                      Cobrar
                    </button>
                  </div>
                ))}
              </ScrollBox>
            )}
          </Card>

          {data.orders.length > 0 && (
            <Card title="Tienda" description="Pedidos entregados y pagados este día.">
              <div className="max-h-72 divide-y divide-bone/10 overflow-y-auto overscroll-contain">
                {data.orders.map((o) => (
                  <div key={o.code} className="flex justify-between py-2 text-sm">
                    <span>{o.code} · {o.customer_name}</span>
                    <span className="font-mono text-[11px]">
                      {formatMoney(o.total_cents)} · {paymentLabels[o.payment_method ?? ''] ?? '—'}
                      {o.payment_reference && <span className="text-bone/45"> · N.º {o.payment_reference}</span>}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {(data.redemptions?.length ?? 0) > 0 && (
            <Card title="Canjes de puntos" description="Premios entregados este día sin cobro: el cliente los pagó con sus puntos.">
              <div className="max-h-72 divide-y divide-bone/10 overflow-y-auto overscroll-contain">
                {(data.redemptions ?? []).map((r) => (
                  <div key={r.code} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                    <span>
                      {r.used_at ? formatClock(r.used_at) : '—'} · {r.reward_name} · {r.customer_name}
                    </span>
                    <span className="font-mono text-[11px] text-bone/50">
                      {r.code} · {r.barber_name ?? r.used_by_name ?? 'sin barbero'}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card title="Cierre de caja" description="Contá el efectivo de la caja y anotalo. Queda registrado quién cerró y la diferencia.">
            {closedToday ? (
              <p className="border border-emerald-400/30 bg-emerald-400/5 p-3 text-sm text-emerald-200">
                Caja del {formatDate(date)} cerrada{closedToday.closed_by ? ` por ${closedToday.closed_by}` : ''}
                {closedToday.created_at ? ` (${formatDateTime(closedToday.created_at)})` : ''}. Se cierra una sola vez por día.
              </p>
            ) : (
            <form onSubmit={close} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="border border-bone/10 p-3">
                  <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Efectivo esperado</p>
                  <p className="mt-1 font-display text-xl font-extrabold">{formatMoney(expected)}</p>
                </div>
                <Field label="Efectivo contado (Q)" value={counted} onChange={setCounted} required placeholder="0.00" />
                <div className="border border-bone/10 p-3">
                  <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Diferencia</p>
                  <p className={`mt-1 font-display text-xl font-extrabold ${diff === null ? 'text-bone/30' : diff === 0 ? 'text-emerald-300' : 'text-amber-200'}`}>
                    {diff === null ? '—' : `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${formatMoney(Math.abs(diff))}`}
                  </p>
                </div>
              </div>
              <TextArea label="Notas (opcional)" value={notes} onChange={setNotes} rows={2} />
              <button type="submit" disabled={busy || !counted} className="btn-brass disabled:opacity-40">
                Cerrar caja del {formatDate(date)}
              </button>
            </form>
            )}

            {data.closings.length > 0 && (
              <div className="mt-5 max-h-60 divide-y divide-bone/10 overflow-y-auto overscroll-contain border-t border-bone/10">
                {data.closings.map((c) => (
                  <div key={c.id} className="flex flex-wrap justify-between gap-2 py-2 text-xs text-bone/60">
                    <span>
                      {c.created_at ? formatDateTime(c.created_at) : formatDate(c.date)} · {c.closed_by ?? '—'}
                      {c.barber_name ? ` · ${c.barber_name}` : ''}
                    </span>
                    <span className="font-mono">
                      Esperado {formatMoney(c.expected_cash_cents)} · Contado {formatMoney(c.counted_cash_cents)} ·{' '}
                      <span className={c.difference_cents === 0 ? 'text-emerald-300' : 'text-amber-200'}>
                        {c.difference_cents === 0 ? 'cuadra' : `${c.difference_cents > 0 ? '+' : '−'}${formatMoney(Math.abs(c.difference_cents))}`}
                      </span>
                    </span>
                    {c.notes && <span className="w-full text-bone/40">{c.notes}</span>}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}

      {data && charging !== null && (() => {
        const a = data.unpaid.find((x) => x.id === charging)
        if (!a) return null
        const draft = paying[a.id] ?? { method: 'cash' as PaymentMethod, amount: (a.price_cents / 100).toFixed(2), tip: '', gift: '', ref: '' }
        const set = (patch: Partial<typeof draft>) => setPaying((p) => ({ ...p, [a.id]: { ...draft, ...patch } }))
        const needsRef = draft.method === 'card' || draft.method === 'transfer'
        return (
          <Modal
            title={a.customer_name}
            subtitle={`Cobrar · ${a.code}`}
            onClose={() => setCharging(null)}
            footer={
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy || (needsRef && !draft.ref.trim())} onClick={() => void pay(a.id, a.price_cents)} className="btn-brass disabled:opacity-40">
                  {busy ? 'Cobrando…' : 'Cobrar'}
                </button>
                <button type="button" onClick={() => setCharging(null)} className="btn-outline-light">Cancelar</button>
              </div>
            }
          >
            <p className="text-sm text-bone/60">{a.start_time} · {a.barber_name ?? '—'} · {a.service_name ?? '—'} · precio {formatMoney(a.price_cents)}</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Select
                label="Medio"
                value={draft.method}
                onChange={(v) => set({ method: v as PaymentMethod })}
                options={Object.entries(paymentLabels).map(([value, label]) => ({ value, label }))}
              />
              {draft.method === 'gift_card' ? (
                <Field label="Código de la tarjeta" value={draft.gift} onChange={(v) => set({ gift: v.toUpperCase() })} placeholder="CB-G-XXXXXX" />
              ) : draft.method === 'package' ? (
                <p className="self-end pb-2 text-[11px] text-bone/45">Se descuenta una sesión del paquete del cliente.</p>
              ) : (
                <Field label="Cobrado (Q)" value={draft.amount} onChange={(v) => set({ amount: v })} />
              )}
              <Field label="Propina (Q)" value={draft.tip} onChange={(v) => set({ tip: v })} placeholder="0" />
              {needsRef && (
                <Field label={draft.method === 'card' ? 'N.º de autorización *' : 'N.º de transferencia *'} value={draft.ref} onChange={(v) => set({ ref: v.toUpperCase() })} required />
              )}
            </div>
          </Modal>
        )
      })()}
    </div>
  )
}
