import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { api, ApiError } from '../lib/api'
import { formatLongDate, formatMoney, statusLabel } from '../lib/format'
import { useToast } from '../context/ToastContext'
import { PageHero } from '../components/PageHero'
import { AddToCalendar } from '../components/AddToCalendar'
import type { Appointment } from '../types'

/** /turno/:token — ver, cancelar o agendar el turno sin cuenta (enlace de la confirmación). */
export function ManageAppointment() {
  const { token = '' } = useParams()
  const { toast } = useToast()
  const [appointment, setAppointment] = useState<Appointment | null>(null)
  const [canCancel, setCanCancel] = useState(false)
  const [hours, setHours] = useState(2)
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null)
  const [params] = useSearchParams()
  const returnedFromPayment = params.get('pago')

  useEffect(() => {
    let alive = true
    let tries = 0
    const load = () =>
      api
        .manageAppointment(token)
        .then((res) => {
          if (!alive) return
          setAppointment(res.appointment)
          setCanCancel(res.can_cancel)
          setHours(res.cancel_hours)
          setCheckoutUrl(res.deposit_checkout_url)
          // Volvió del pago: la confirmación puede tardar unos segundos (webhook).
          if (returnedFromPayment === 'ok' && res.appointment.deposit_status === 'pending' && tries++ < 5) {
            setTimeout(load, 3000)
          }
        })
        .catch(() => alive && setError('No encontramos ese turno. Revisá el enlace.'))
    void load()
    return () => {
      alive = false
    }
  }, [token, returnedFromPayment])

  const cancel = async () => {
    setBusy(true)
    try {
      const res = await api.cancelByToken(token)
      setAppointment(res.appointment)
      setCanCancel(false)
      setConfirming(false)
      toast(res.message)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cancelar el turno.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const active = appointment && appointment.deposit_status !== 'pending' && (appointment.status === 'pending' || appointment.status === 'confirmed')

  return (
    <>
      <PageHero eyebrow="Tu turno" title={appointment ? appointment.code : 'Turno'} />
      <section className="bg-bone py-14 sm:py-20">
        <div className="container-x max-w-3xl">
          {error && <p className="text-sm text-red-700">{error}</p>}
          {!appointment && !error && <p className="text-sm text-ink/50">Cargando…</p>}

          {appointment?.deposit_status === 'pending' && (
            <div className="mb-6 border border-brass/40 bg-brass/10 p-5 text-sm text-ink/75">
              {returnedFromPayment === 'ok' ? (
                <p>Estamos confirmando tu pago… esto tarda unos segundos.</p>
              ) : (
                <p>
                  Tu lugar está apartado. Para confirmarlo pagá la seña de <strong>{formatMoney(appointment.deposit_cents ?? 0)}</strong>.
                </p>
              )}
              {checkoutUrl && (
                <a href={checkoutUrl} className="btn-solid mt-3">
                  Pagar seña
                </a>
              )}
            </div>
          )}
          {appointment?.deposit_status === 'paid' && returnedFromPayment === 'ok' && (
            <p className="mb-6 border border-emerald-700/30 bg-emerald-500/10 p-4 text-sm text-emerald-800">
              ¡Seña recibida! Tu turno está confirmado.
            </p>
          )}
          {appointment?.deposit_status === 'expired' && (
            <p className="mb-6 border border-ink/15 bg-paper p-4 text-sm text-ink/60">
              No recibimos la seña a tiempo y el horario se liberó. Podés reservar de nuevo.
            </p>
          )}

          {appointment && (
            <div className="grid gap-8 border border-ink/10 bg-paper p-6 sm:p-8 md:grid-cols-[1fr_220px]">
              <div>
                <span className="border border-ink/20 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.14em]">
                  {statusLabel[appointment.status] ?? appointment.status}
                </span>
                <dl className="mt-6 grid gap-4 sm:grid-cols-2">
                  <div>
                    <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink/40">Servicio</dt>
                    <dd className="mt-1 text-sm font-medium">{appointment.service?.name}</dd>
                    <dd className="font-mono text-[11px] text-ink/50">{formatMoney(appointment.price_cents)}</dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink/40">Barbero</dt>
                    <dd className="mt-1 text-sm font-medium">{appointment.barber?.name}</dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink/40">Fecha</dt>
                    <dd className="mt-1 text-sm font-medium">{formatLongDate(appointment.date)}</dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink/40">Hora</dt>
                    <dd className="mt-1 text-sm font-medium">{appointment.start_time} – {appointment.end_time}</dd>
                  </div>
                </dl>

                {active && (
                  <div className="mt-6">
                    <AddToCalendar appointment={appointment} manageToken={token} />
                  </div>
                )}

                <div className="mt-6 flex flex-wrap gap-2">
                  {active && canCancel && !confirming && (
                    <button type="button" onClick={() => setConfirming(true)} className="btn-outline">
                      Cancelar turno
                    </button>
                  )}
                  {confirming && (
                    <>
                      <button type="button" disabled={busy} onClick={() => void cancel()} className="btn-solid disabled:opacity-50">
                        {busy ? 'Cancelando…' : 'Sí, cancelar'}
                      </button>
                      <button type="button" onClick={() => setConfirming(false)} className="btn-outline">
                        No, lo mantengo
                      </button>
                    </>
                  )}
                  {!active && (
                    <Link to="/reservar" className="btn-solid">
                      Reservar otro turno
                    </Link>
                  )}
                </div>
                {active && !canCancel && (
                  <p className="mt-3 text-xs text-ink/50">
                    Ya no se puede cancelar en línea (hasta {hours} horas antes). Escribinos por WhatsApp.
                  </p>
                )}
              </div>

              {active && (
                <div className="flex flex-col items-center border-t border-ink/10 pt-6 md:border-l md:border-t-0 md:pl-6 md:pt-0">
                  <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-ink/40">QR de check-in</p>
                  <div className="mt-3 bg-white p-3">
                    <QRCodeSVG value={appointment.code} size={160} level="M" />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </>
  )
}
