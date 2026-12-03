import { useMemo, useState } from 'react'
import { ExclamationTriangleIcon, PlusIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { formatMoney } from '../lib/format'
import type { BarberClientLookup } from '../types'
import { emptyPayment, PaymentPicker, paymentReady } from './PaymentPicker'
import type { PaymentDraft } from './PaymentPicker'
import { formatPhone } from '../lib/phone'

export type WalkInChoice = { serviceId: number; extraIds: number[]; barberId?: number; payment: PaymentDraft }

/**
 * QR de cliente escaneado: llegó sin cita. El barbero elige qué servicio le hizo (y extras),
 * ve el total y los puntos, y lo registra. Si el cliente tenía cita hoy, se sugiere validar esa.
 */
export function WalkInDialog({
  lookup,
  busy,
  onCancel,
  onConfirm,
  onUseAppointment,
}: {
  lookup: BarberClientLookup
  busy: boolean
  onCancel: () => void
  onConfirm: (choice: WalkInChoice) => void
  onUseAppointment: (code: string) => void
}) {
  const { client, today_appointment: today } = lookup
  const [serviceId, setServiceId] = useState('')
  const [extraIds, setExtraIds] = useState<number[]>([])
  const [pick, setPick] = useState('')
  const [barberId, setBarberId] = useState('')
  const [payment, setPayment] = useState<PaymentDraft>(emptyPayment)

  const byId = useMemo(() => new Map(lookup.services.map((s) => [s.id, s])), [lookup.services])
  const main = byId.get(Number(serviceId))
  const added = extraIds.map((id) => byId.get(id)).filter((s): s is NonNullable<typeof s> => Boolean(s))
  const total = (main?.price_cents ?? 0) + added.reduce((sum, s) => sum + s.price_cents, 0)
  const points = Math.floor(total / 100) * lookup.points_per_quetzal
  const needsBarber = lookup.barbers.length > 0
  const ready = Boolean(main) && (!needsBarber || Boolean(barberId)) && paymentReady(payment)

  const addPicked = () => {
    const id = Number(pick)
    if (!id) return
    setExtraIds((current) => [...current, id])
    setPick('')
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-ink/80 p-4" role="dialog" aria-modal="true" aria-labelledby="walkin-title">
      <div className="my-auto w-full max-w-md border border-brass/50 bg-ink p-5 text-bone shadow-2xl sm:p-6">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-brass">Cliente sin cita · {client.member_code}</p>
        <h2 id="walkin-title" className="mt-2 font-display text-2xl font-extrabold tracking-tight">{client.name}</h2>
        <p className="mt-1 font-mono text-[11px] text-bone/50">
          {client.points} pts{client.phone ? ` · ${formatPhone(client.phone)}` : ''}
        </p>

        {today && (
          <div className="mt-4 border border-amber-400/40 bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-200">
            <p className="flex items-start gap-2">
              <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
              Tiene cita hoy a las {today.start_time}
              {today.service ? ` (${today.service}${today.barber ? ` con ${today.barber}` : ''})` : ''}. Si es esa, validá la cita
              en vez de registrar otro servicio.
            </p>
            <button
              type="button"
              onClick={() => onUseAppointment(today.code)}
              className="mt-2 font-mono text-[10px] uppercase tracking-[0.12em] text-brass underline underline-offset-4"
            >
              Validar la cita {today.code}
            </button>
          </div>
        )}

        <div className="mt-5 space-y-3 border-y border-bone/10 py-4 text-sm">
          {needsBarber && (
            <label className="block">
              <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">¿Quién lo atendió?</span>
              <select value={barberId} onChange={(event) => setBarberId(event.target.value)} className="field-light">
                <option value="">Elegí el barbero…</option>
                {lookup.barbers.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="block">
            <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">¿Qué servicio se realizó?</span>
            <select value={serviceId} onChange={(event) => setServiceId(event.target.value)} className="field-light">
              <option value="">Elegí el servicio…</option>
              {lookup.services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {formatMoney(s.price_cents)}
                </option>
              ))}
            </select>
          </label>

          {added.map((extra, index) => (
            <p key={`${extra.id}-${index}`} className="flex items-center justify-between gap-3 text-brass">
              <span>+ {extra.name}</span>
              <span className="flex items-center gap-2 font-mono">
                {formatMoney(extra.price_cents)}
                <button
                  type="button"
                  aria-label={`Quitar ${extra.name}`}
                  onClick={() => setExtraIds((current) => current.filter((_, i) => i !== index))}
                  className="p-1 text-bone/50 hover:text-bone"
                >
                  <XMarkIcon className="h-4 w-4" />
                </button>
              </span>
            </p>
          ))}

          {main && (
            <div className="flex gap-2">
              <select value={pick} onChange={(event) => setPick(event.target.value)} aria-label="Servicio para agregar" className="field-light flex-1">
                <option value="">Agregar otro servicio…</option>
                {lookup.services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {formatMoney(s.price_cents)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={addPicked}
                disabled={!pick}
                className="flex items-center gap-1 border border-brass/60 px-3 font-mono text-[10px] uppercase tracking-[0.12em] text-brass disabled:opacity-40"
              >
                <PlusIcon className="h-3.5 w-3.5" />
                Agregar
              </button>
            </div>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="border border-bone/15 p-3">
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Total</p>
            <p className="mt-1 font-display text-xl font-extrabold">{formatMoney(total)}</p>
          </div>
          <div className="border border-bone/15 p-3">
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Puntos</p>
            <p className="mt-1 font-display text-xl font-extrabold text-brass">+{points}</p>
          </div>
        </div>

        <PaymentPicker value={payment} onChange={setPayment} />
        <p className="mt-3 text-xs text-bone/45">Queda registrado a tu nombre en la agenda de hoy como “sin cita”.</p>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="flex-1 border border-bone/20 px-4 py-3 font-mono text-[10px] uppercase tracking-[0.14em] text-bone/60 hover:text-bone disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => main && onConfirm({ serviceId: main.id, extraIds, barberId: barberId ? Number(barberId) : undefined, payment })}
            disabled={busy || !ready}
            className="btn-brass flex-[2] justify-center disabled:opacity-50"
          >
            {busy ? 'Guardando…' : 'Registrar y sumar puntos'}
          </button>
        </div>
      </div>
    </div>
  )
}
