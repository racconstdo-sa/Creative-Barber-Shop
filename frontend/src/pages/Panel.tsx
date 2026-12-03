import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowPathIcon, CheckCircleIcon, QrCodeIcon, XCircleIcon } from '@heroicons/react/24/outline'
import { api, ApiError } from '../lib/api'
import { formatClock, formatLongDate, formatMoney, paymentLabels, statusLabel, todayISO } from '../lib/format'
import { formatPhone, phoneTel } from '../lib/phone'
import { DateInput } from '../components/DateInput'
import { canUseBarberPanel } from '../lib/permissions'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { useToast } from '../context/ToastContext'
import { AuthForm } from '../components/AuthForm'
import { QrScanner } from '../components/QrScanner'
import { NoShowBadge } from '../components/NoShowBadge'
import { AppointmentReviewDialog } from '../components/AppointmentReviewDialog'
import type { ReviewChoice } from '../components/AppointmentReviewDialog'
import { WalkInDialog } from '../components/WalkInDialog'
import type { WalkInChoice } from '../components/WalkInDialog'
import type { Agenda, BarberClientLookup, BarberLookup } from '../types'
import { emptyPayment, needsReference, paymentPayload, tipCents } from '../components/PaymentPicker'
import type { PaymentDraft } from '../components/PaymentPicker'

/** QR de cliente (identificación fija): PREFIJO-C-XXXXXXXX. Los de turno son PREFIJO-XXXXXX. */
const MEMBER_CODE = /^[A-Z]{2,4}-C-[A-Z0-9]{8}$/

/** "Cobro: Tarjeta N.º 004512 + propina Q20." para el aviso al validar. */
function paymentSummary(payment: PaymentDraft): string {
  if (!payment.method) return ''
  const tip = tipCents(payment)
  const reference = needsReference(payment.method) && payment.reference.trim() ? ` N.º ${payment.reference.trim()}` : ''
  return `Cobro: ${paymentLabels[payment.method]}${reference}${tip ? ` + propina ${formatMoney(tip)}` : ''}.`
}

type Banner = { tone: 'ok' | 'error'; message: string } | null

/** Resultado de validar un QR, en grande y en el centro: en el celular el banner de arriba queda fuera de la pantalla. */
type ScanResult = { kind: 'checkin' | 'redeem'; code: string; tone: 'loading' | 'ok' | 'error'; message?: string; title?: string } | null

/** Vibración corta si salió bien, doble si falló (si el teléfono lo permite). */
function vibrate(tone: 'ok' | 'error') {
  try {
    navigator.vibrate?.(tone === 'ok' ? 120 : [80, 60, 80])
  } catch {
    // Sin vibración no pasa nada.
  }
}

function ScanResultDialog({ result, onClose }: { result: NonNullable<ScanResult>; onClose: () => void }) {
  const title = result.title ?? (
    result.tone === 'loading'
      ? 'Validando…'
      : result.tone === 'ok'
        ? result.kind === 'checkin' ? 'Turno validado' : 'Canje aplicado'
        : result.kind === 'checkin' ? 'No se pudo validar' : 'No se pudo aplicar el canje')

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/80 p-4" role="alertdialog" aria-modal="true" aria-labelledby="scan-result-title">
      <div
        className={`w-full max-w-sm border p-6 text-center shadow-2xl ${
          result.tone === 'ok'
            ? 'border-emerald-500/60 bg-[#0f1f17]'
            : result.tone === 'error'
              ? 'border-red-500/60 bg-[#231313]'
              : 'border-bone/20 bg-ink'
        }`}
      >
        {result.tone === 'loading' ? (
          <ArrowPathIcon className="mx-auto h-14 w-14 animate-spin text-bone/60" />
        ) : result.tone === 'ok' ? (
          <CheckCircleIcon className="mx-auto h-16 w-16 text-emerald-400" />
        ) : (
          <XCircleIcon className="mx-auto h-16 w-16 text-red-400" />
        )}
        <h2 id="scan-result-title" className="mt-4 font-display text-2xl font-extrabold tracking-tight text-bone">{title}</h2>
        <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.14em] text-bone/45">{result.code}</p>
        {result.message && <p className="mt-4 text-sm leading-relaxed text-bone/80">{result.message}</p>}
        {result.tone !== 'loading' && (
          <button type="button" onClick={onClose} autoFocus className="btn-brass mt-6 w-full justify-center">
            Listo
          </button>
        )}
      </div>
    </div>
  )
}

export function Panel() {
  const { user, loading, logout } = useAuth()

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink">
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-bone/40">Cargando panel…</p>
      </div>
    )
  }

  if (!user || !canUseBarberPanel(user)) {
    return (
      <div className="min-h-screen bg-ink pb-16 pt-28 text-bone">
        <div className="container-x max-w-md">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-brass">Panel del equipo</p>
          <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight">Entrá a tu silla.</h1>
          <p className="mt-3 text-sm leading-relaxed text-bone/50">
            Este panel es para barberos y administración. Desde acá validás los QR de tus turnos y los
            canjes de puntos.
          </p>

          {user?.role === 'client' && (
            <p className="mt-5 border border-brass/40 bg-brass/10 p-3 text-xs leading-relaxed text-bone/70">
              Estás con la cuenta de cliente <strong>{user.email}</strong>. Entrá con una cuenta de
              barbero para usar el panel.
            </p>
          )}

          <div className="mt-6 bg-bone p-6 text-ink">
            <AuthForm allowRegister={false} />
          </div>

          <Link to="/" className="mt-6 inline-block font-mono text-[10px] uppercase tracking-[0.16em] text-bone/40 hover:text-bone">
            ← Volver al sitio
          </Link>
        </div>
      </div>
    )
  }

  return <PanelDashboard onLogout={logout} />
}

function PanelDashboard({ onLogout }: { onLogout: () => Promise<void> }) {
  const { user, setUser } = useAuth()
  const { site, settings } = useSettings()
  const { toast } = useToast()

  const [date, setDate] = useState(todayISO())
  const [agenda, setAgenda] = useState<Agenda | null>(null)
  const [loadingAgenda, setLoadingAgenda] = useState(true)
  const [code, setCode] = useState('')
  const [redeemCode, setRedeemCode] = useState('')
  const [banner, setBanner] = useState<Banner>(null)
  const [scanResult, setScanResult] = useState<ScanResult>(null)
  // Turno escaneado, para confirmar (o ajustar) el servicio antes de validar.
  const [review, setReview] = useState<BarberLookup | null>(null)
  // Cliente que llegó sin cita (escaneado su QR de cliente).
  const [walkIn, setWalkIn] = useState<BarberClientLookup | null>(null)
  const [busy, setBusy] = useState<'checkin' | 'redeem' | null>(null)

  const loadAgenda = useCallback(
    async (targetDate: string) => {
      setLoadingAgenda(true)

      try {
        const data = await api.agenda(targetDate)
        setAgenda(data)
      } catch (cause) {
        toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar la agenda.', 'error')
      } finally {
        setLoadingAgenda(false)
      }
    },
    [toast],
  )

  useEffect(() => {
    void loadAgenda(date)
  }, [date, loadAgenda])

  /** Paso 1: al escanear (o escribir el código) se muestra el turno para confirmar el servicio. */
  const openAppointment = async (raw: string) => {
    const value = raw.trim()
    if (!value) return

    const upper = value.toUpperCase()
    const isClient = MEMBER_CODE.test(upper)
    setCode(upper)
    setBusy('checkin')
    setBanner(null)
    setWalkIn(null)
    setScanResult({ kind: 'checkin', code: upper, tone: 'loading', title: isClient ? 'Buscando cliente…' : 'Buscando turno…' })

    try {
      if (isClient) {
        setWalkIn(await api.barberClient(upper))
      } else {
        setReview(await api.barberLookup(value))
      }
      setScanResult(null)
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos buscar el turno.'
      setBanner({ tone: 'error', message })
      setScanResult({ kind: 'checkin', code: upper, tone: 'error', message })
      vibrate('error')
    } finally {
      setBusy(null)
    }
  }

  /** Paso 2: validar (con el cambio de servicio o los extras, si los hay) o, si ya estaba validado, agregar servicios. */
  const confirmReview = async (choice: ReviewChoice) => {
    if (!review) return
    const value = review.appointment.code
    const afterCheckin = review.action === 'add_extras'
    setBusy('checkin')

    try {
      let message: string
      let balance: number | null
      if (afterCheckin) {
        const result = await api.barberAddExtras(value, choice.extraIds)
        message = result.message
        balance = result.balance
      } else {
        const payment = choice.payment ?? emptyPayment
        const result = await api.checkin(value, paymentPayload(payment), {
          service_id: choice.serviceId,
          extra_service_ids: choice.extraIds.length ? choice.extraIds : undefined,
        })
        message = `${result.message} ${paymentSummary(payment)}`
        balance = result.balance
      }
      setReview(null)
      setBanner({ tone: 'ok', message })
      setScanResult({ kind: 'checkin', code: value, tone: 'ok', message, title: afterCheckin ? 'Servicio agregado' : undefined })
      vibrate('ok')
      setCode('')
      setUser((current) => (current ? { ...current, points: balance ?? current.points } : current))
      await loadAgenda(date)
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar el turno.'
      setReview(null)
      setBanner({ tone: 'error', message })
      setScanResult({ kind: 'checkin', code: value, tone: 'error', message, title: afterCheckin ? 'No se pudo agregar' : undefined })
      vibrate('error')
    } finally {
      setBusy(null)
    }
  }

  /** Cliente sin cita: registrar el servicio que se le hizo y sumarle los puntos. */
  const confirmWalkIn = async (choice: WalkInChoice) => {
    if (!walkIn) return
    const memberCode = walkIn.client.member_code
    setBusy('checkin')

    try {
      const result = await api.walkIn({
        member_code: memberCode,
        service_id: choice.serviceId,
        extra_service_ids: choice.extraIds.length ? choice.extraIds : undefined,
        barber_id: choice.barberId,
        ...paymentPayload(choice.payment),
      })
      const message = `${result.message} ${paymentSummary(choice.payment)}`
      setWalkIn(null)
      setBanner({ tone: 'ok', message })
      setScanResult({ kind: 'checkin', code: memberCode, tone: 'ok', message, title: 'Servicio registrado' })
      vibrate('ok')
      setCode('')
      await loadAgenda(date)
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos registrar el servicio.'
      setWalkIn(null)
      setBanner({ tone: 'error', message })
      setScanResult({ kind: 'checkin', code: memberCode, tone: 'error', message, title: 'No se pudo registrar' })
      vibrate('error')
    } finally {
      setBusy(null)
    }
  }

  const checkin = (event: FormEvent) => {
    event.preventDefault()
    void openAppointment(code)
  }

  const runRedeem = async (raw: string) => {
    const value = raw.trim()
    if (!value) return

    setRedeemCode(value)
    setBusy('redeem')
    setBanner(null)
    setScanResult({ kind: 'redeem', code: value.toUpperCase(), tone: 'loading' })

    try {
      const result = await api.barberRedeem(value)
      setBanner({ tone: 'ok', message: result.message })
      setScanResult({ kind: 'redeem', code: value.toUpperCase(), tone: 'ok', message: result.message })
      vibrate('ok')
      setRedeemCode('')
      await loadAgenda(date)
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos aplicar el canje.'
      setBanner({ tone: 'error', message })
      setScanResult({ kind: 'redeem', code: value.toUpperCase(), tone: 'error', message })
      vibrate('error')
    } finally {
      setBusy(null)
    }
  }

  const redeem = (event: FormEvent) => {
    event.preventDefault()
    void runRedeem(redeemCode)
  }

  const appointments = agenda?.appointments ?? []
  const summary = agenda?.summary

  return (
    <div className="min-h-screen bg-ink pb-16 pt-24 text-bone">
      {scanResult && <ScanResultDialog result={scanResult} onClose={() => setScanResult(null)} />}
      {walkIn && (
        <WalkInDialog
          lookup={walkIn}
          busy={busy === 'checkin'}
          onCancel={() => setWalkIn(null)}
          onConfirm={(choice) => void confirmWalkIn(choice)}
          onUseAppointment={(appointmentCode) => {
            setWalkIn(null)
            void openAppointment(appointmentCode)
          }}
        />
      )}
      {review && (
        <AppointmentReviewDialog
          lookup={review}
          busy={busy === 'checkin'}
          onCancel={() => setReview(null)}
          onConfirm={(choice) => void confirmReview(choice)}
        />
      )}
      <div className="container-x">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-bone/15 pb-6">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-brass">Panel · {site.name}</p>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight">
              Agenda de {user?.name.split(' ')[0]}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {(user?.role === 'admin' || user?.role === 'receptionist' || (user?.permissions ?? []).includes('*') || (user?.permissions ?? []).length > 0) && (
              <Link
                to="/admin"
                className="border border-brass/50 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-brass transition-colors hover:bg-brass hover:text-ink"
              >
                Administración
              </Link>
            )}
            <a href="/" className="font-mono text-[10px] uppercase tracking-[0.14em] text-bone/40 hover:text-bone">
              Ver sitio
            </a>
            <button
              type="button"
              onClick={() => void onLogout()}
              className="border border-bone/20 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-bone/60 transition-colors hover:border-bone hover:text-bone"
            >
              Salir
            </button>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-end gap-4">
          <label className="block">
            <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">
              Día
            </span>
            <div className="w-[170px]">
              <DateInput
                value={date}
                onChange={(value) => value && setDate(value)}
                className="w-full border border-bone/20 bg-transparent px-3 py-2 font-mono text-[12px] text-bone [color-scheme:dark] focus:border-brass focus:outline-none"
              />
            </div>
          </label>

          <button
            type="button"
            onClick={() => void loadAgenda(date)}
            className="flex items-center gap-2 border border-bone/20 px-3 py-2.5 font-mono text-[10px] uppercase tracking-[0.14em] text-bone/60 transition-colors hover:border-bone hover:text-bone"
          >
            <ArrowPathIcon className={`h-3.5 w-3.5 ${loadingAgenda ? 'animate-spin' : ''}`} />
            Actualizar
          </button>

          <button
            type="button"
            onClick={() => setDate(todayISO())}
            className="font-mono text-[10px] uppercase tracking-[0.14em] text-brass underline underline-offset-4"
          >
            Ir a hoy
          </button>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            ['Turnos', summary?.total ?? 0],
            ['Pendientes', summary?.pending ?? 0],
            ['Completados', summary?.completed ?? 0],
            ['Caja del día', formatMoney(summary?.revenue_cents ?? 0)],
            ['Propinas', formatMoney(summary?.tips_cents ?? 0)],
          ].map(([label, value]) => (
            <div key={label} className="border border-bone/15 p-4">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">{label}</p>
              <p className="mt-2 font-display text-2xl font-extrabold">{value}</p>
            </div>
          ))}
        </div>

        {banner && (
          <div
            className={`mt-6 border p-4 text-sm ${
              banner.tone === 'ok'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-red-500/40 bg-red-500/10 text-red-200'
            }`}
          >
            {banner.message}
          </div>
        )}

        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_360px]">
          <section>
            <div className="flex items-baseline justify-between border-b border-bone/15 pb-3">
              <h2 className="font-display text-xl font-extrabold tracking-tight">
                {formatLongDate(date)}
              </h2>
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-bone/35">
                {appointments.length} turnos
              </p>
            </div>

            {loadingAgenda ? (
              <div className="mt-4 space-y-2">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="h-20 animate-pulse bg-bone/5" />
                ))}
              </div>
            ) : appointments.length === 0 ? (
              <p className="mt-6 border border-bone/10 p-6 text-sm text-bone/45">
                No hay turnos para este día. Aprovechá para afilar la navaja.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-bone/10 border-y border-bone/10">
                {appointments.map((appointment) => (
                  <div key={appointment.code} className="flex flex-wrap items-start justify-between gap-4 py-4">
                    <div className="flex items-start gap-4">
                      <p className="w-14 shrink-0 font-mono text-[13px] text-brass">
                        {appointment.start_time}
                      </p>
                      <div>
                        <p className="text-sm font-medium">
                          {appointment.customer_name}
                          <span className="ml-2 font-mono text-[9px] uppercase tracking-[0.1em] text-bone/35">
                            {appointment.code}
                          </span>
                          <NoShowBadge count={appointment.customer_no_shows} />
                          {appointment.walk_in && (
                            <span className="ml-2 border border-bone/25 px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-[0.12em] text-bone/50">Sin cita</span>
                          )}
                        </p>
                        <p className="mt-0.5 text-xs text-bone/50">
                          {[appointment.service.name, ...(appointment.extras ?? []).map((extra) => extra.name)].join(' + ')} · {appointment.end_time}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-[9px] uppercase tracking-[0.1em] text-bone/30">
                          <span>{formatMoney(appointment.price_cents)}</span>
                          {appointment.points_awarded > 0 && (
                            <span className="text-brass">+{appointment.points_awarded} pts</span>
                          )}
                          <a href={`tel:${phoneTel(appointment.customer_phone)}`} className="text-bone/50 hover:text-bone">
                            {formatPhone(appointment.customer_phone)}
                          </a>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-2">
                    <span
                      className={`border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.1em] ${
                        appointment.status === 'completed'
                          ? 'border-bone/30 text-bone/60'
                          : appointment.status === 'cancelled'
                            ? 'border-red-500/40 text-red-300'
                            : 'border-brass/50 text-brass'
                      }`}
                    >
                      {statusLabel[appointment.status] ?? appointment.status}
                    </span>
                    {date === todayISO() && ['pending', 'confirmed', 'completed'].includes(appointment.status) && (
                      <button
                        type="button"
                        onClick={() => void openAppointment(appointment.code)}
                        disabled={busy === 'checkin'}
                        className="font-mono text-[9px] uppercase tracking-[0.12em] text-brass underline underline-offset-4 disabled:opacity-50"
                      >
                        {appointment.status === 'completed' ? 'Agregar servicio' : 'Validar'}
                      </button>
                    )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-8 flex items-baseline justify-between border-b border-bone/15 pb-3">
              <h2 className="font-display text-lg font-extrabold tracking-tight">Canjes del día</h2>
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-bone/35">
                {agenda?.redemptions?.length ?? 0} aplicados
              </p>
            </div>
            {!loadingAgenda && (agenda?.redemptions?.length ?? 0) === 0 ? (
              <p className="mt-3 text-xs text-bone/40">Ningún premio entregado con puntos este día.</p>
            ) : (
              <div className="mt-2 divide-y divide-bone/10">
                {(agenda?.redemptions ?? []).map((item) => (
                  <div key={item.code} className="flex flex-wrap items-start justify-between gap-3 py-3">
                    <div className="flex items-start gap-4">
                      <p className="w-14 shrink-0 font-mono text-[13px] text-brass">{item.used_at ? formatClock(item.used_at) : '—'}</p>
                      <div>
                        <p className="text-sm font-medium">{item.reward_name ?? 'Premio'}</p>
                        <p className="mt-0.5 text-xs text-bone/50">
                          {item.customer_name ?? 'Cliente'}
                          <span className="ml-2 font-mono text-[9px] uppercase tracking-[0.1em] text-bone/35">{item.code}</span>
                        </p>
                        {!user?.barber_id && item.barber_name && (
                          <p className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-bone/35">Entregó {item.barber_name}</p>
                        )}
                      </div>
                    </div>
                    <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-bone/40">{item.points_spent} pts</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <aside className="space-y-4">
            {user?.barber_id ? (
              <label className="flex items-start gap-2 border border-bone/15 p-4 text-xs leading-relaxed text-bone/60">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={user.barber_alerts ?? true}
                  onChange={async (event) => {
                    try {
                      const res = await api.updatePreferences({ barber_alerts: event.target.checked })
                      setUser((current) => (current ? { ...current, barber_alerts: res.user.barber_alerts } : current))
                      toast(res.message)
                    } catch (cause) {
                      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar.', 'error')
                    }
                  }}
                />
                Avisarme por WhatsApp o correo cuando me reservan, cancelan o mueven un turno.
              </label>
            ) : null}
            <form onSubmit={checkin} className="border border-brass/40 bg-brass/[0.06] p-5">
              <div className="flex items-center gap-2">
                <QrCodeIcon className="h-4 w-4 text-brass" />
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-brass">Validar turno</p>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-bone/50">
                Escaneá el QR del turno o escribí el código. Antes de validar confirmás el servicio:
                si cambió de idea o agregó algo, lo ajustás y los puntos se calculan con el total. Si llegó
                sin cita, escaneá su QR de cliente y elegí qué servicio le hiciste.
              </p>
              <QrScanner onDetect={(value) => void openAppointment(value)} label="Escanear QR de turno" />
              <label className="mt-3 block">
                <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">
                  Código del turno o del cliente
                </span>
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value.toUpperCase())}
                  placeholder={`${settings.code_prefix || 'CB'}-XXXXXX`}
                  className="field-light font-mono tracking-[0.1em]"
                />
              </label>
              <p className="mt-3 text-[11px] leading-relaxed text-bone/40">
                El cobro se elige al confirmar. Con tarjeta o transferencia se pide el N.º de comprobante.
              </p>
              <button type="submit" disabled={busy === 'checkin'} className="btn-brass mt-3 w-full disabled:opacity-50">
                {busy === 'checkin' ? 'Buscando…' : 'Validar QR'}
              </button>
            </form>

            <form onSubmit={redeem} className="border border-bone/15 p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-bone/60">Canje de puntos</p>
              <p className="mt-3 text-xs leading-relaxed text-bone/40">
                Si el cliente viene con un canje, escaneá su QR o ingresá el código para marcarlo como usado.
              </p>
              <QrScanner onDetect={(value) => void runRedeem(value)} label="Escanear QR de canje" />
              <label className="mt-3 block">
                <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">
                  Código del canje
                </span>
                <input
                  value={redeemCode}
                  onChange={(event) => setRedeemCode(event.target.value.toUpperCase())}
                  placeholder={`${settings.code_prefix || 'CB'}-R-XXXXX`}
                  className="field-light font-mono tracking-[0.1em]"
                />
              </label>
              <button
                type="submit"
                disabled={busy === 'redeem'}
                className="mt-3 w-full border border-bone/25 px-4 py-3 font-mono text-[10px] uppercase tracking-[0.14em] text-bone transition-colors hover:bg-bone hover:text-ink disabled:opacity-50"
              >
                {busy === 'redeem' ? 'Aplicando…' : 'Aplicar canje'}
              </button>
            </form>

          </aside>
        </div>
      </div>
    </div>
  )
}
