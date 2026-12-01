import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowPathIcon, QrCodeIcon } from '@heroicons/react/24/outline'
import { api, ApiError } from '../lib/api'
import { formatLongDate, formatMoney, paymentLabels, statusLabel, todayISO } from '../lib/format'
import { canUseBarberPanel } from '../lib/permissions'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { useToast } from '../context/ToastContext'
import { AuthForm } from '../components/AuthForm'
import { QrScanner } from '../components/QrScanner'
import { NoShowBadge } from '../components/NoShowBadge'
import type { Agenda, PaymentMethod } from '../types'

type Banner = { tone: 'ok' | 'error'; message: string } | null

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
  const [busy, setBusy] = useState<'checkin' | 'redeem' | null>(null)
  // Cobro al validar: vacío = se registra después (Admin › Caja).
  const [payMethod, setPayMethod] = useState<PaymentMethod | ''>('')
  const [tip, setTip] = useState('')
  const [giftCode, setGiftCode] = useState('')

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

  const runCheckin = async (raw: string) => {
    const value = raw.trim()
    if (!value) return

    setCode(value)
    setBusy('checkin')
    setBanner(null)

    try {
      const tipCents = Math.max(0, Math.round((Number(tip.replace(',', '.')) || 0) * 100))
      const result = await api.checkin(
        value,
        payMethod ? { payment_method: payMethod, tip_cents: tipCents, gift_code: payMethod === 'gift_card' ? giftCode : undefined } : undefined,
      )
      setBanner({
        tone: 'ok',
        message: payMethod
          ? `${result.message} Cobro: ${paymentLabels[payMethod]}${tipCents ? ` + propina ${formatMoney(tipCents)}` : ''}.`
          : result.message,
      })
      setCode('')
      setTip('')
      setGiftCode('')
      setUser((current) =>
        current ? { ...current, points: result.balance ?? current.points } : current,
      )
      await loadAgenda(date)
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos validar el código.'
      setBanner({ tone: 'error', message })
    } finally {
      setBusy(null)
    }
  }

  const checkin = (event: FormEvent) => {
    event.preventDefault()
    void runCheckin(code)
  }

  const runRedeem = async (raw: string) => {
    const value = raw.trim()
    if (!value) return

    setRedeemCode(value)
    setBusy('redeem')
    setBanner(null)

    try {
      const result = await api.barberRedeem(value)
      setBanner({ tone: 'ok', message: result.message })
      setRedeemCode('')
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos aplicar el canje.'
      setBanner({ tone: 'error', message })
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
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="border border-bone/20 bg-transparent px-3 py-2 font-mono text-[12px] text-bone [color-scheme:dark] focus:border-brass focus:outline-none"
            />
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
                        </p>
                        <p className="mt-0.5 text-xs text-bone/50">
                          {appointment.service.name} · {appointment.end_time}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-[9px] uppercase tracking-[0.1em] text-bone/30">
                          <span>{formatMoney(appointment.price_cents)}</span>
                          {appointment.points_awarded > 0 && (
                            <span className="text-brass">+{appointment.points_awarded} pts</span>
                          )}
                          <a href={`tel:${appointment.customer_phone}`} className="text-bone/50 hover:text-bone">
                            {appointment.customer_phone}
                          </a>
                        </div>
                      </div>
                    </div>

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
                Escaneá el QR del cliente o escribí el código. Se marca completado y se acreditan los
                puntos.
              </p>
              <QrScanner onDetect={(value) => void runCheckin(value)} label="Escanear QR de turno" />
              <label className="mt-3 block">
                <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">
                  Código del turno
                </span>
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value.toUpperCase())}
                  placeholder={`${settings.code_prefix || 'CB'}-XXXXXX`}
                  className="field-light font-mono tracking-[0.1em]"
                />
              </label>
              <div className="mt-3">
                <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Cobro</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {([['', 'Después'], ['cash', 'Efectivo'], ['card', 'Tarjeta'], ['transfer', 'Transferencia'], ['package', 'Paquete'], ['gift_card', 'Tarjeta regalo']] as const).map(([value, label]) => (
                    <button
                      key={value || 'later'}
                      type="button"
                      onClick={() => setPayMethod(value)}
                      className={`border px-2 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] transition-colors ${
                        payMethod === value ? 'border-brass bg-brass text-ink' : 'border-bone/20 text-bone/60 hover:border-bone/50'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {payMethod === 'gift_card' && (
                  <label className="mt-2 block">
                    <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Código de la tarjeta</span>
                    <input value={giftCode} onChange={(event) => setGiftCode(event.target.value.toUpperCase())} placeholder={`${settings.code_prefix || 'CB'}-G-XXXXXX`} className="field-light font-mono" />
                  </label>
                )}
                {payMethod && (
                  <label className="mt-2 block">
                    <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Propina (Q, opcional)</span>
                    <input value={tip} onChange={(event) => setTip(event.target.value)} inputMode="decimal" placeholder="0" className="field-light" />
                  </label>
                )}
              </div>
              <button type="submit" disabled={busy === 'checkin'} className="btn-brass mt-3 w-full disabled:opacity-50">
                {busy === 'checkin' ? 'Validando…' : 'Validar QR'}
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
