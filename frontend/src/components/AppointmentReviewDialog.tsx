import { useMemo, useState } from 'react'
import { ExclamationTriangleIcon, PlusIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { formatMoney } from '../lib/format'
import type { BarberLookup } from '../types'
import { emptyPayment, PaymentPicker, paymentReady } from './PaymentPicker'
import type { PaymentDraft } from './PaymentPicker'

/** payment: solo al validar (al agregar servicios a un turno ya validado no se vuelve a cobrar). */
export type ReviewChoice = { serviceId?: number; extraIds: number[]; payment?: PaymentDraft }

function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

function fromMinutes(total: number): string {
  const capped = Math.min(total, 23 * 60 + 59)
  return `${String(Math.floor(capped / 60)).padStart(2, '0')}:${String(capped % 60).padStart(2, '0')}`
}

const sum = (items: { price_cents?: number; duration_min?: number }[], key: 'price_cents' | 'duration_min') =>
  items.reduce((total, item) => total + (item[key] ?? 0), 0)

/**
 * Lo que ve el barbero al escanear el QR, antes de validar: el servicio reservado y, si el
 * cliente cambió de idea o agregó algo, la opción de ajustarlo con el nuevo total y los puntos.
 * Si el turno ya se validó hoy, solo deja agregar servicios (suma los puntos de diferencia).
 */
export function AppointmentReviewDialog({
  lookup,
  busy,
  onCancel,
  onConfirm,
}: {
  lookup: BarberLookup
  busy: boolean
  onCancel: () => void
  onConfirm: (choice: ReviewChoice) => void
}) {
  const { appointment, action, next_appointment: next } = lookup
  const afterCheckin = action === 'add_extras'
  const existing = appointment.extras ?? []

  const [editing, setEditing] = useState(afterCheckin)
  const [serviceId, setServiceId] = useState(appointment.service.id)
  const [extraIds, setExtraIds] = useState<number[]>([])
  const [pick, setPick] = useState('')
  const [payment, setPayment] = useState<PaymentDraft>(emptyPayment)

  const services = useMemo(() => {
    const list = [...lookup.services]
    // El servicio reservado puede estar desactivado hoy: igual se muestra como opción.
    if (!list.some((s) => s.id === appointment.service.id)) {
      list.unshift({ id: appointment.service.id, name: appointment.service.name, price_cents: 0, duration_min: 0 })
    }
    return list
  }, [lookup.services, appointment.service])
  const byId = useMemo(() => new Map(lookup.services.map((s) => [s.id, s])), [lookup.services])

  const changed = serviceId !== appointment.service.id
  const main = changed ? byId.get(serviceId) : undefined
  const added = extraIds.map((id) => byId.get(id)).filter((s): s is NonNullable<typeof s> => Boolean(s))

  // Precio y tiempo del servicio principal tal como se reservaron (sin los extras ya cargados).
  const bookedBaseCents = appointment.price_cents - sum(existing, 'price_cents')
  const bookedBaseMin = toMinutes(appointment.end_time) - toMinutes(appointment.start_time) - sum(existing, 'duration_min')

  const total = (main ? main.price_cents : bookedBaseCents) + sum(existing, 'price_cents') + sum(added, 'price_cents')
  const minutes = (main ? main.duration_min : bookedBaseMin) + sum(existing, 'duration_min') + sum(added, 'duration_min')
  const endTime = fromMinutes(toMinutes(appointment.start_time) + minutes)
  const points = Math.floor(total / 100) * lookup.points_per_quetzal
  const pointsNow = afterCheckin ? Math.max(0, points - appointment.points_awarded) : points
  const overlaps = Boolean(next && toMinutes(endTime) > toMinutes(next.start_time))
  const dirty = changed || added.length > 0

  const addPicked = () => {
    const id = Number(pick)
    if (!id) return
    setExtraIds((current) => [...current, id])
    setPick('')
  }

  const canConfirm = afterCheckin ? added.length > 0 : paymentReady(payment)
  const confirm = () => onConfirm({ serviceId: changed ? serviceId : undefined, extraIds, payment: afterCheckin ? undefined : payment })

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-ink/80 p-4" role="dialog" aria-modal="true" aria-labelledby="review-title">
      <div className="my-auto w-full max-w-md border border-brass/50 bg-ink p-5 text-bone shadow-2xl sm:p-6">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-brass">
          {afterCheckin ? 'Turno ya validado' : 'Confirmá el servicio'} · {appointment.code}
        </p>
        <h2 id="review-title" className="mt-2 font-display text-2xl font-extrabold tracking-tight">{appointment.customer_name}</h2>
        <p className="mt-1 font-mono text-[11px] text-bone/50">
          {appointment.start_time} – {dirty ? endTime : appointment.end_time}
        </p>

        <div className="mt-5 space-y-2 border-y border-bone/10 py-4 text-sm">
          {editing && !afterCheckin ? (
            <label className="block">
              <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Servicio principal</span>
              <select value={serviceId} onChange={(event) => setServiceId(Number(event.target.value))} className="field-light">
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.id === appointment.service.id ? ' (reservado)' : ` · ${formatMoney(s.price_cents)}`}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="flex justify-between gap-3">
              <span>{appointment.service.name}</span>
              <span className="font-mono text-bone/60">{formatMoney(bookedBaseCents)}</span>
            </p>
          )}

          {existing.map((extra) => (
            <p key={extra.id} className="flex justify-between gap-3 text-bone/70">
              <span>+ {extra.name}</span>
              <span className="font-mono text-bone/50">{formatMoney(extra.price_cents)}</span>
            </p>
          ))}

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

          {editing && (
            <div className="flex gap-2 pt-1">
              <select value={pick} onChange={(event) => setPick(event.target.value)} aria-label="Servicio para agregar" className="field-light flex-1">
                <option value="">Agregar servicio…</option>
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
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">{afterCheckin ? 'Puntos a sumar' : 'Puntos'}</p>
            <p className="mt-1 font-display text-xl font-extrabold text-brass">
              {lookup.customer_has_account ? `+${pointsNow}` : '—'}
            </p>
          </div>
        </div>

        {!lookup.customer_has_account && (
          <p className="mt-3 text-xs text-bone/50">El cliente no tiene cuenta: el turno no suma puntos.</p>
        )}
        {dirty && overlaps && next && (
          <p className="mt-3 flex items-start gap-2 border border-amber-400/40 bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-200">
            <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
            Con este cambio terminás a las {endTime} y se cruza con tu cita de las {next.start_time} ({next.customer_name}).
          </p>
        )}
        {dirty && <p className="mt-3 text-xs text-bone/45">El cambio queda registrado a tu nombre.</p>}
        {!afterCheckin && <PaymentPicker value={payment} onChange={setPayment} />}
        {afterCheckin && appointment.paid_at && (
          <p className="mt-3 text-xs text-bone/50">El extra se suma al cobro ya registrado.</p>
        )}

        {!editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="mt-4 w-full border border-bone/25 px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.14em] text-bone/80 hover:border-bone"
          >
            Cambiar / agregar servicio
          </button>
        )}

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
            onClick={confirm}
            disabled={busy || !canConfirm}
            className="btn-brass flex-[2] justify-center disabled:opacity-50"
          >
            {busy ? 'Guardando…' : afterCheckin ? 'Agregar y sumar puntos' : 'Validar'}
          </button>
        </div>
      </div>
    </div>
  )
}
