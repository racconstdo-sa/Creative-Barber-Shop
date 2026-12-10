import { useCallback, useEffect, useRef, useState } from 'react'
import { useScrollFade } from '../lib/useScrollFade'
import type { FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowPathIcon,
  ArrowRightIcon,
  ArrowTopRightOnSquareIcon,
  QrCodeIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline'
import { QRCodeSVG } from 'qrcode.react'
import { AddToCalendar } from '../components/AddToCalendar'
import { DateInput } from '../components/DateInput'
import { api, ApiError } from '../lib/api'
import { formatDateTime, formatLongDate, formatMoney, formatShortDate, statusLabel, statusTone, weekdayLong } from '../lib/format'
import { canUseBarberPanel } from '../lib/permissions'
import { isNetworkError, readOffline, saveOffline } from '../lib/offlineCache'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { useToast } from '../context/ToastContext'
import { AuthForm } from '../components/AuthForm'
import { AuthShell } from '../components/AuthShell'
import { InstallAppCard } from '../components/InstallAppCard'
import { Reveal } from '../components/Reveal'
import type { AccountData, Appointment, Barber, Order, Service, SlotDay } from '../types'
import { waLink } from '../data/site'

// Mi QR va primero: es lo que se le muestra al barbero al terminar el corte.
type Tab = 'qr' | 'turnos' | 'puntos' | 'canjes' | 'pedidos' | 'preferencias'
const TABS: Tab[] = ['qr', 'turnos', 'puntos', 'canjes', 'pedidos', 'preferencias']

export function Account() {
  const { user, loading, logout } = useAuth()
  const [params] = useSearchParams()

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-bone">
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink/40">Cargando tu cuenta…</p>
      </div>
    )
  }

  if (!user) {
    const service = params.get('service')
    return (
      <AuthShell
        eyebrow="Mi cuenta"
        title="Tus puntos,"
        script="tu silla"
        description="Entrá para ver tus turnos y canjear premios. Si es tu primera vez, creás la cuenta en diez segundos."
        points={[
          'Tus turnos, para reprogramar o cancelar sin llamar.',
          'El QR de check-in: lo mostrás al llegar.',
          'Cada corte suma puntos para canjear premios.',
        ]}
        footer={
          <p className="text-[12px] text-ink/50">
            ¿Sos del equipo?{' '}
            <Link to="/panel" className="text-ink underline underline-offset-4">
              Panel
            </Link>
          </p>
        }
      >
        <AuthForm compact onSuccess={() => window.scrollTo({ top: 0 })} />
        {service && (
          <p className="mt-6 text-center text-[12px] text-ink/50">
            ¿Venís de reservar?{' '}
            <Link to={`/reservar?service=${service}`} className="text-ink underline underline-offset-4">
              Volver a tu reserva
            </Link>
          </p>
        )}
      </AuthShell>
    )
  }

  return <Dashboard onLogout={logout} />
}

const VERIFY_MESSAGES: Record<string, [string, 'success' | 'error']> = {
  '1': ['Listo, tu correo quedó confirmado.', 'success'],
  vencido: ['El enlace de verificación venció. Pedí uno nuevo abajo.', 'error'],
  invalido: ['Ese enlace de verificación no es válido. Pedí uno nuevo abajo.', 'error'],
}

function Dashboard({ onLogout }: { onLogout: () => Promise<void> }) {
  const { user, setUser } = useAuth()
  const { site } = useSettings()
  const { toast } = useToast()
  const [params, setParams] = useSearchParams()
  const [data, setData] = useState<AccountData | null>(null)
  const [offlineSince, setOfflineSince] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<Tab>(() => {
    const requested = params.get('tab')
    return requested && TABS.includes(requested as Tab) ? (requested as Tab) : 'qr'
  })
  const [busy, setBusy] = useState<string | null>(null)
  const [rescheduling, setRescheduling] = useState<Appointment | null>(null)
  const tabsRef = useRef<HTMLDivElement>(null)
  useScrollFade(tabsRef, [loading, user?.id])
  // En el celular la pestaña elegida queda a la vista dentro de la tira.
  useEffect(() => {
    const list = tabsRef.current
    const active = list?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (list && active) list.scrollLeft = active.offsetLeft - (list.clientWidth - active.clientWidth) / 2
  }, [tab])
  const [birthday, setBirthday] = useState(user?.birthday ?? '')
  useEffect(() => setBirthday(user?.birthday ?? ''), [user?.birthday])

  const load = useCallback(async () => {
    try {
      const account = await api.account()
      setData(account)
      setOfflineSince(null)
      saveOffline('account', account)
    } catch (cause) {
      const cached = isNetworkError(cause) ? readOffline<AccountData>('account') : null
      if (cached) {
        // Sin conexión: se muestran los últimos datos guardados (turnos y QR incluidos).
        setData(cached.data)
        setOfflineSince(cached.savedAt)
      } else {
        toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar tu cuenta.', 'error')
      }
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const result = params.get('verificado')
    if (!result) return
    const [message, tone] = VERIFY_MESSAGES[result] ?? VERIFY_MESSAGES.invalido
    toast(message, tone)
    if (result === '1' && user) setUser({ ...user, email_verified: true })
    const next = new URLSearchParams(params)
    next.delete('verificado')
    setParams(next, { replace: true })
    // Solo reacciona al parámetro que llega desde el enlace del correo.
  }, [params])

  const resendVerification = async () => {
    setBusy('verify')
    try {
      const res = await api.resendVerification()
      toast(res.message)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos reenviar el correo.', 'error')
    } finally {
      setBusy(null)
    }
  }

  const savePreference = async (payload: { marketing_opt_out?: boolean; birthday?: string | null }) => {
    setBusy('prefs')
    try {
      const res = await api.updatePreferences(payload)
      if (user) setUser({ ...user, marketing_opt_out: res.user.marketing_opt_out, birthday: res.user.birthday })
      toast(res.message)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar tu preferencia.', 'error')
    } finally {
      setBusy(null)
    }
  }

  const toggleComeback = async (enabled: boolean) => {
    setBusy('prefs')
    try {
      const res = await api.updatePreferences({ comeback_reminders: enabled })
      if (user) setUser({ ...user, comeback_reminders: res.user.comeback_reminders })
      toast(res.message)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar tu preferencia.', 'error')
    } finally {
      setBusy(null)
    }
  }

  const cancel = async (appointment: Appointment) => {
    if (
      !window.confirm(
        `¿Cancelar el turno del ${formatLongDate(appointment.date)} a las ${appointment.start_time}? Podés hacerlo hasta ${site.cancellationHours} horas antes.`,
      )
    ) {
      return
    }

    setBusy(appointment.code)

    try {
      await api.cancelAppointment(appointment.code)
      toast('Turno cancelado.')
      await load()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cancelar el turno.', 'error')
    } finally {
      setBusy(null)
    }
  }

  const cancelOrder = async (order: Order) => {
    if (!window.confirm(`¿Cancelar el pedido ${order.code}? Se devuelve el stock de los productos.`)) {
      return
    }

    setBusy(order.code)
    try {
      const result = await api.cancelOrder(order.code)
      toast(result.message)
      await load()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cancelar el pedido.', 'error')
    } finally {
      setBusy(null)
    }
  }

  const redeem = async (rewardId: number) => {
    setBusy(`reward-${rewardId}`)

    try {
      const result = await api.redeem(rewardId)
      toast(result.message)
      await load()
      setTab('canjes')
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos canjear el premio.', 'error')
    } finally {
      setBusy(null)
    }
  }

  const balance = data?.balance ?? 0
  const lastCompleted = (data?.history ?? []).find((a) => a.status === 'completed' && a.service?.slug && a.barber?.slug)
  const pendingRedemptions = data?.redemptions.filter((item) => item.status === 'pending') ?? []
  const nextReward = (data?.rewards ?? [])
    .filter((reward) => reward.points_cost > balance)
    .sort((a, b) => a.points_cost - b.points_cost)[0]
  const progress = nextReward ? Math.min(100, Math.round((balance / nextReward.points_cost) * 100)) : 100

  const tabs: { key: Tab; label: string }[] = [
    { key: 'qr', label: 'Mi QR' },
    { key: 'turnos', label: 'Turnos' },
    { key: 'puntos', label: 'Puntos' },
    { key: 'canjes', label: 'Canjes' },
    { key: 'pedidos', label: 'Pedidos' },
    { key: 'preferencias', label: 'Preferencias' },
  ]

  // En el celular las pestañas no entran todas: la elegida se desplaza a la vista.
  useEffect(() => {
    const bar = tabsRef.current
    const active = bar?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (bar && active && typeof bar.scrollTo === 'function') {
      bar.scrollTo({ left: Math.max(0, active.offsetLeft - 16), behavior: 'smooth' })
    }
  }, [tab])

  /** Desde la tarjeta de arriba: abre la pestaña y baja hasta ella. */
  const openTab = (key: Tab) => {
    setTab(key)
    tabsRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }

  const firstName = (user?.name ?? '').split(' ')[0]

  return (
    <>
      <header className="relative overflow-hidden bg-ink pb-10 pt-28 text-bone sm:pb-14 sm:pt-36">
        <div className="container-x grid items-end gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:gap-12">
          <div className="animate-rise">
            <p className="eyebrow text-brass">Mi cuenta</p>
            <h1 className="mt-4 font-display text-headline font-extrabold">Hola, {firstName}.</h1>
            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-bone/60">
              Tus turnos, tus puntos y tus pedidos en un solo lugar.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link to="/reservar" className="btn-brass">
                Reservar otro turno
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </Link>
              {user && canUseBarberPanel(user) && (
                <Link to="/panel" className="btn-outline-light">
                  Panel del barbero
                </Link>
              )}
              <button
                type="button"
                onClick={() => void onLogout()}
                className="font-mono text-[10px] uppercase tracking-[0.16em] text-bone/50 underline underline-offset-4 hover:text-bone"
              >
                Cerrar sesión
              </button>
            </div>
          </div>

          {/* Resumen compacto: saldo y QR a mano, al lado del saludo. */}
          <div className="grid animate-rise grid-cols-[minmax(0,1fr)_auto] border border-bone/15 bg-bone/[0.04] [animation-delay:120ms]">
            <button
              type="button"
              onClick={() => openTab('puntos')}
              className="p-5 text-left transition-colors hover:bg-bone/[0.05]"
            >
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-brass">Tus puntos</p>
              <p className="mt-1 font-display text-4xl font-extrabold tracking-tight">
                {data ? balance : '—'}
                <span className="ml-2 font-mono text-[10px] font-normal uppercase tracking-[0.16em] text-bone/45">pts</span>
              </p>
              <div className="mt-3 h-1 overflow-hidden bg-bone/15">
                <div className="h-full bg-brass transition-all duration-700" style={{ width: `${data ? progress : 0}%` }} />
              </div>
              <p className="mt-2 text-[12px] leading-snug text-bone/55">
                {!data
                  ? 'Cargando…'
                  : nextReward
                    ? `Te faltan ${nextReward.points_cost - balance} pts para ${nextReward.name}.`
                    : 'Ya podés canjear cualquier premio.'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => openTab('qr')}
              className="flex w-28 flex-col items-center justify-center gap-2 border-l border-bone/15 bg-brass px-3 text-ink transition-colors hover:bg-bone sm:w-32"
            >
              <QrCodeIcon className="h-8 w-8" />
              <span className="text-center font-mono text-[10px] uppercase leading-tight tracking-[0.14em]">
                Mostrar
                <br />
                mi QR
              </span>
            </button>
          </div>
        </div>
      </header>

      <section className="bg-bone pb-16 pt-8 sm:pb-20 sm:pt-10">
        <div className="container-x">
          {offlineSince && (
            <p className="mb-4 border border-ink/15 bg-paper p-3 text-sm text-ink/70">
              Estás sin conexión. Te mostramos tus datos guardados del {formatDateTime(offlineSince)}; tu QR sigue
              sirviendo para el check-in.
            </p>
          )}

          {user?.email_verified === false && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border border-brass/50 bg-brass/10 p-4">
              <p className="text-sm leading-relaxed text-ink/80">
                <strong>Confirmá tu correo</strong> ({user.email}) para poder canjear tus puntos. Te mandamos un enlace
                al crear la cuenta.
              </p>
              <button
                type="button"
                onClick={() => void resendVerification()}
                disabled={busy === 'verify' || !!offlineSince}
                className="btn-solid disabled:opacity-50"
              >
                {busy === 'verify' ? 'Enviando…' : 'Reenviar enlace'}
              </button>
            </div>
          )}

          <div
            ref={tabsRef}
            role="tablist"
            aria-label="Secciones de tu cuenta"
            className="relative flex scroll-mt-28 gap-1 overflow-x-auto border-b border-ink/15 no-scrollbar"
          >
            {tabs.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={tab === item.key}
                onClick={() => setTab(item.key)}
                className={`shrink-0 border-b-2 px-4 py-3 font-mono text-[11px] uppercase tracking-[0.14em] transition-colors ${
                  tab === item.key ? 'border-brass text-ink' : 'border-transparent text-ink/45 hover:text-ink'
                }`}
              >
                {item.label}
                {item.key === 'canjes' && pendingRedemptions.length > 0 && (
                  <span className="ml-2 bg-brass px-1.5 py-0.5 text-[9px] text-ink">
                    {pendingRedemptions.length}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="pt-8">
            {loading && (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="h-20 animate-pulse bg-ink/5" />
                ))}
              </div>
            )}

            {!loading && tab === 'turnos' && (
              <div className="grid gap-8 lg:grid-cols-2">
                <div>
                  <h2 className="font-display text-xl font-extrabold tracking-tight">Próximos</h2>

                  {(data?.upcoming ?? []).length === 0 && (
                    <div className="mt-4 border border-ink/15 bg-paper p-6">
                      <p className="text-sm text-ink/55">No tenés turnos agendados.</p>
                      <Link to="/reservar" className="btn-solid mt-4">
                        Reservar
                      </Link>
                    </div>
                  )}

                  <div className="mt-4 space-y-3">
                    {(data?.upcoming ?? []).map((appointment) => (
                      <Reveal key={appointment.code}>
                        <article className="border border-ink/15 bg-paper p-5">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink/40">
                                {appointment.code}
                              </p>
                              <p className="mt-1 font-display text-lg font-semibold leading-tight">
                                {appointment.service.name}
                              </p>
                              <p className="text-sm text-ink/55">con {appointment.barber.name}</p>
                            </div>
                            <span
                              className={`border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.12em] ${
                                statusTone[appointment.status] ?? 'border-ink/20'
                              }`}
                            >
                              {statusLabel[appointment.status] ?? appointment.status}
                            </span>
                          </div>

                          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-ink/10 pt-3 text-sm">
                            <span>{formatLongDate(appointment.date)}</span>
                            <span className="font-mono text-[12px]">
                              {appointment.start_time} – {appointment.end_time}
                            </span>
                            <span className="ml-auto font-mono text-[12px]">
                              {formatMoney(appointment.price_cents)}
                            </span>
                          </div>

                          <div className="mt-4 flex flex-wrap gap-2">
                            <button type="button" onClick={() => setTab('qr')} className="btn-solid text-[9px]">
                              Ver QR
                            </button>
                            <button
                              type="button"
                              onClick={() => setRescheduling(appointment)}
                              className="btn-outline text-[9px]"
                            >
                              Reprogramar
                            </button>
                            <button
                              type="button"
                              onClick={() => void cancel(appointment)}
                              disabled={busy === appointment.code}
                              className="btn-outline text-[9px] disabled:opacity-40"
                            >
                              {busy === appointment.code ? 'Cancelando…' : 'Cancelar turno'}
                            </button>
                          </div>
                        </article>
                      </Reveal>
                    ))}
                  </div>
                </div>

                <div>
                  {(data?.packages ?? []).some((p) => p.usable) && (
                    <div className="mb-8">
                      <h2 className="font-display text-xl font-extrabold tracking-tight">Mis paquetes</h2>
                      <div className="mt-4 space-y-2">
                        {(data?.packages ?? []).filter((p) => p.usable).map((p) => (
                          <div key={p.id} className="flex items-baseline justify-between gap-3 border border-ink/15 bg-paper p-4">
                            <div>
                              <p className="text-sm font-medium">{p.name}</p>
                              <p className="font-mono text-[10px] text-ink/45">
                                {p.service_name ?? 'Cualquier servicio'}{p.expires_at ? ` · vence ${formatLongDate(p.expires_at)}` : ''}
                              </p>
                            </div>
                            <p className="font-mono text-[11px] text-brass">{p.remaining} de {p.sessions_total} sesiones</p>
                          </div>
                        ))}
                      </div>
                      <p className="mt-2 text-[11px] text-ink/45">Al cobrar tu turno decile al barbero que usás tu paquete.</p>
                    </div>
                  )}

                  <div className="flex items-baseline justify-between gap-3">
                    <h2 className="font-display text-xl font-extrabold tracking-tight">Historial</h2>
                    {lastCompleted && (
                      <Link
                        to={`/reservar?service=${lastCompleted.service.slug}&barber=${lastCompleted.barber.slug}`}
                        className="btn-solid text-[9px]"
                      >
                        Repetir mi último corte
                      </Link>
                    )}
                  </div>

                  {(data?.history ?? []).length === 0 ? (
                    <p className="mt-4 border border-ink/15 bg-paper p-6 text-sm text-ink/55">
                      Todavía no tenés cortes registrados.
                    </p>
                  ) : (
                    <div className="mt-4 divide-y divide-ink/10 border-y border-ink/10">
                      {(data?.history ?? []).map((appointment) => (
                        <div key={appointment.code} className="flex items-baseline justify-between gap-4 py-3">
                          <div>
                            <p className="text-sm font-medium">{appointment.service.name}</p>
                            <p className="font-mono text-[10px] text-ink/45">
                              {formatLongDate(appointment.date)} · {appointment.barber.name}
                            </p>
                            {/* Una cita cancelada o a la que no vino no es un corte hecho: se aclara. */}
                            {appointment.status !== 'completed' && (
                              <span className={`mt-1 inline-block border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] ${statusTone[appointment.status] ?? 'border-ink/20'}`}>
                                {statusLabel[appointment.status] ?? appointment.status}
                              </span>
                            )}
                          </div>
                          <div className="text-right">
                            <p className={`font-mono text-[11px] ${appointment.status === 'completed' ? '' : 'text-ink/35 line-through'}`}>{formatMoney(appointment.price_cents)}</p>
                            {appointment.points_awarded > 0 && (
                              <p className="font-mono text-[9px] uppercase tracking-[0.1em] text-brass">
                                +{appointment.points_awarded} pts
                              </p>
                            )}
                            {appointment.service?.slug && appointment.barber?.slug && (
                              <Link
                                to={`/reservar?service=${appointment.service.slug}&barber=${appointment.barber.slug}`}
                                className="mt-1 inline-block font-mono text-[9px] uppercase tracking-[0.12em] text-ink/50 underline-offset-4 hover:text-ink hover:underline"
                              >
                                Repetir
                              </Link>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {!loading && tab === 'puntos' && (
              <div className="max-w-2xl">
                <div className="flex items-baseline justify-between border-b border-ink/15 pb-3">
                  <h2 className="font-display text-xl font-extrabold tracking-tight">Movimientos</h2>
                  <p className="font-mono text-[11px] text-brass">{balance} pts</p>
                </div>
                <p className="mt-3 text-[13px] leading-relaxed text-ink/55">
                  {site.pointsPerQuetzal} {site.pointsPerQuetzal === 1 ? 'punto' : 'puntos'} por quetzal en servicios. El
                  barbero escanea tu QR al terminar y se acredita solo.
                </p>

                {(data?.transactions ?? []).length === 0 ? (
                  <p className="mt-6 text-sm text-ink/55">
                    Todavía no hay movimientos. Tu primer corte suma puntos.
                  </p>
                ) : (
                  <div className="divide-y divide-ink/10">
                    {(data?.transactions ?? []).map((transaction) => (
                      <div key={transaction.id} className="flex items-baseline justify-between gap-4 py-3">
                        <div>
                          <p className="text-sm">{transaction.reason}</p>
                          <p className="font-mono text-[10px] text-ink/40">
                            {formatDateTime(transaction.created_at)}
                          </p>
                        </div>
                        <p
                          className={`font-mono text-[13px] ${
                            transaction.points > 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {transaction.points > 0 ? '+' : ''}
                          {transaction.points}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {!loading && tab === 'qr' && (
              <div>
                {data?.member_code && (
                  <div className="mb-10 flex flex-col items-center gap-5 border border-ink/15 bg-paper p-6 sm:flex-row sm:items-center">
                    <div className="w-fit bg-white p-3">
                      <QRCodeSVG value={data.member_code} size={150} level="M" />
                    </div>
                    <div className="text-center sm:text-left">
                      <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink/40">Tu QR de cliente</p>
                      <h2 className="mt-1 font-display text-xl font-extrabold tracking-tight">Tu identificación en {site.name}</h2>
                      <p className="mt-2 max-w-md text-sm leading-relaxed text-ink/55">
                        Es siempre el mismo. Si llegás sin cita, mostráselo al barbero al terminar: registra el servicio
                        que te hizo y los puntos caen en tu cuenta.
                      </p>
                      <p className="mt-3 font-mono text-[13px] tracking-[0.12em]">{data.member_code}</p>
                    </div>
                  </div>
                )}

                <h2 className="font-display text-xl font-extrabold tracking-tight">Tu QR de check-in</h2>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink/55">
                  Mostralo al barbero cuando te sentés. Él lo escanea desde el panel y los puntos caen directo
                  en tu cuenta.
                </p>

                {(data?.upcoming ?? []).length === 0 ? (
                  <div className="mt-6 border border-ink/15 bg-paper p-6">
                    <p className="text-sm text-ink/55">No tenés turnos próximos para mostrar.</p>
                    <Link to="/reservar" className="btn-solid mt-4">
                      Reservar un turno
                    </Link>
                  </div>
                ) : (
                  <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {(data?.upcoming ?? []).map((appointment) => (
                      <div key={appointment.code} className="border border-ink/15 bg-paper p-5 text-center">
                        <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink/40">
                          {formatLongDate(appointment.date)} · {appointment.start_time}
                        </p>
                        <p className="mt-1 text-sm font-medium">{appointment.service.name}</p>
                        <div className="mx-auto mt-4 w-fit bg-white p-3">
                          <QRCodeSVG value={appointment.code} size={160} level="M" />
                        </div>
                        <p className="mt-3 font-mono text-[13px] tracking-[0.12em]">{appointment.code}</p>
                        <p className="mt-1 text-[10px] text-ink/40">Válido solo el día del turno</p>
                        {appointment.manage_token && (
                          <div className="mt-4 flex justify-center border-t border-ink/10 pt-3">
                            <AddToCalendar appointment={appointment} manageToken={appointment.manage_token} />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <InstallAppCard />
              </div>
            )}

            {!loading && tab === 'canjes' && (
              <div className="grid gap-10 lg:grid-cols-2">
                <div>
                  <div className="flex items-baseline justify-between border-b border-ink/15 pb-3">
                    <h2 className="font-display text-xl font-extrabold tracking-tight">Premios</h2>
                    <p className="font-mono text-[11px] text-brass">{balance} pts</p>
                  </div>

                  <div className="mt-4 space-y-3">
                    {(data?.rewards ?? []).map((reward) => {
                      const canRedeem = balance >= reward.points_cost && (reward.stock === null || reward.stock > 0)
                      const isBusy = busy === `reward-${reward.id}`

                      return (
                        <div key={reward.id} className="border border-ink/15 bg-paper p-4">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="font-display text-base font-semibold">{reward.name}</p>
                              <p className="mt-1 text-xs leading-relaxed text-ink/50">{reward.description}</p>
                            </div>
                            <span className="shrink-0 font-mono text-[11px] text-brass">
                              {reward.points_cost} pts
                            </span>
                          </div>

                          <div className="mt-3 flex items-center justify-between gap-3 border-t border-ink/10 pt-3">
                            <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-ink/35">
                              {reward.stock === null
                                ? 'Disponible'
                                : reward.stock > 0
                                  ? `${reward.stock} disponibles`
                                  : 'Agotado'}
                            </p>
                            <button
                              type="button"
                              disabled={!canRedeem || isBusy}
                              onClick={() => void redeem(reward.id)}
                              className="btn-solid text-[9px] disabled:cursor-not-allowed disabled:opacity-35"
                            >
                              {isBusy ? 'Canjeando…' : canRedeem ? 'Canjear' : 'Faltan puntos'}
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>

                <div>
                  <div className="flex items-baseline justify-between border-b border-ink/15 pb-3">
                    <h2 className="font-display text-xl font-extrabold tracking-tight">Mis canjes</h2>
                    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink/40">
                      Mostralos en el studio
                    </p>
                  </div>

                  {(data?.redemptions ?? []).length === 0 ? (
                    <p className="mt-4 text-sm text-ink/55">Todavía no canjeaste nada.</p>
                  ) : (
                    <div className="mt-4 space-y-3">
                      {(data?.redemptions ?? []).map((redemption) => (
                        <div key={redemption.code} className="border border-ink/15 bg-paper p-4">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-sm font-medium">{redemption.reward?.name}</p>
                              <p className="mt-1 font-mono text-[10px] text-ink/45">
                                {redemption.code} · {redemption.points_spent} pts
                              </p>
                              {redemption.expires_at && redemption.status === 'pending' && (
                                <p className="mt-1 text-[11px] text-ink/45">
                                  Vence: {formatLongDate(redemption.expires_at)}
                                </p>
                              )}
                            </div>
                            <span
                              className={`border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.1em] ${
                                statusTone[redemption.status] ?? 'border-ink/20'
                              }`}
                            >
                              {statusLabel[redemption.status] ?? redemption.status}
                            </span>
                          </div>

                          {redemption.status === 'pending' && (
                            <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-ink/10 pt-3">
                              <div className="bg-white p-2">
                                <QRCodeSVG value={redemption.code} size={88} level="M" />
                              </div>
                              <p className="max-w-[12rem] text-[11px] leading-relaxed text-ink/50">
                                Mostrá este QR o dictá el código en el studio para usar tu premio.
                              </p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="mt-6 border border-brass/40 bg-brass/10 p-4 text-[11px] leading-relaxed text-ink/60">
                    Los canjes se aplican una sola vez y no son acumulables con otras promociones. No tienen
                    valor en efectivo.
                  </div>
                </div>
              </div>
            )}

            {!loading && tab === 'pedidos' && (
              <div className="max-w-3xl">
                <div className="flex items-baseline justify-between border-b border-ink/15 pb-3">
                  <h2 className="font-display text-xl font-extrabold tracking-tight">Mis pedidos</h2>
                  <Link to="/tienda" className="link-underline font-mono text-[10px] uppercase tracking-[0.14em]">
                    Ir a la tienda
                  </Link>
                </div>

                {(data?.orders ?? []).length === 0 ? (
                  <div className="mt-4 border border-ink/15 bg-paper p-6">
                    <p className="text-sm text-ink/55">Todavía no hiciste pedidos.</p>
                    <Link to="/tienda" className="btn-solid mt-4">
                      Ver productos
                    </Link>
                  </div>
                ) : (
                  <div className="mt-4 space-y-3">
                    {(data?.orders ?? []).map((order) => (
                      <div key={order.code} className="border border-ink/15 bg-paper p-5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink/40">
                              {order.code}
                            </p>
                            <p className="mt-1 font-display text-lg font-semibold">
                              {formatMoney(order.total_cents)}
                            </p>
                            {(order.discount_cents ?? 0) > 0 && (
                              <p className="font-mono text-[10px] text-emerald-700">
                                Desc. {formatMoney(order.discount_cents || 0)}{order.coupon_code ? ` · ${order.coupon_code}` : ''}
                              </p>
                            )}
                            <p className="font-mono text-[10px] text-ink/40">
                              {order.created_at ? formatDateTime(order.created_at) : ''}
                            </p>
                          </div>
                          <span
                            className={`border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.12em] ${
                              statusTone[order.status] ?? 'border-ink/20'
                            }`}
                          >
                            {statusLabel[order.status] ?? order.status}
                          </span>
                        </div>

                        <div className="mt-3 divide-y divide-ink/10 border-y border-ink/10 text-sm">
                          {order.items.map((item) => (
                            <div key={item.name} className="flex justify-between py-2">
                              <span>
                                {item.quantity} × {item.name}
                              </span>
                              <span className="font-mono text-[11px]">{formatMoney(item.line_total_cents)}</span>
                            </div>
                          ))}
                        </div>

                        <div className="mt-4 flex flex-wrap gap-2">
                          <Link to={`/pedido/${order.code}`} className="btn-solid text-[9px]">
                            Ver comprobante
                          </Link>
                          {order.status === 'pending' && (
                            <button
                              type="button"
                              disabled={busy === order.code}
                              onClick={() => void cancelOrder(order)}
                              className="btn-outline text-[9px] disabled:opacity-40"
                            >
                              {busy === order.code ? 'Cancelando…' : 'Cancelar pedido'}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {!loading && tab === 'preferencias' && (
              <div className="max-w-2xl">
                <h2 className="font-display text-xl font-extrabold tracking-tight">Avisos y datos</h2>
                <p className="mt-2 text-sm leading-relaxed text-ink/55">
                  Los avisos de tus turnos (confirmación y recordatorio) te llegan siempre.
                </p>

                <div className="mt-6 divide-y divide-ink/10 border border-ink/15 bg-paper">
                  <label className="flex cursor-pointer items-start gap-3 p-4 text-sm text-ink/70">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 shrink-0 accent-ink"
                      checked={user?.comeback_reminders !== false}
                      disabled={busy === 'prefs' || !!offlineSince}
                      onChange={(event) => void toggleComeback(event.target.checked)}
                    />
                    <span>
                      <strong className="text-ink">Avisame cuando me toque el próximo corte.</strong> Te escribimos una
                      vez, unas semanas después de tu última visita, con un enlace para reservar con el mismo barbero.
                    </span>
                  </label>

                  <label className="flex cursor-pointer items-start gap-3 p-4 text-sm text-ink/70">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 shrink-0 accent-ink"
                      checked={user?.marketing_opt_out !== true}
                      disabled={busy === 'prefs' || !!offlineSince}
                      onChange={(event) => void savePreference({ marketing_opt_out: !event.target.checked })}
                    />
                    <span>
                      <strong className="text-ink">Mandame promociones y novedades.</strong> Pocas veces y siempre las
                      podés apagar acá.
                    </span>
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-ink/70">
                    <span>
                      <strong className="text-ink">Tu cumpleaños</strong> (opcional): ese día te saludamos
                      {site.name ? ` desde ${site.name}` : ''}.
                    </span>
                    <div className="w-[190px]">
                      <DateInput
                        ariaLabel="Fecha de cumpleaños"
                        value={birthday}
                        min="1920-01-01"
                        max={new Date().toISOString().slice(0, 10)}
                        calendar="custom"
                        calendarStart="years"
                        calendarYear={new Date().getFullYear() - 25}
                        disabled={busy === 'prefs' || !!offlineSince}
                        onChange={(value) => {
                          setBirthday(value)
                          if ((value || null) !== (user?.birthday ?? null)) void savePreference({ birthday: value || null })
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="mt-14 flex flex-wrap items-center justify-between gap-3 border-t border-ink/15 pt-5">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink/40">Cuenta: {user?.email}</p>
            {site.whatsapp && (
              <a
                href={waLink(site.whatsapp, `Hola ${site.name}, tengo una duda sobre mis puntos.`)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-ink/50 hover:text-ink"
              >
                Ayuda con mis puntos
                <ArrowTopRightOnSquareIcon className="h-3 w-3" />
              </a>
            )}
          </div>
        </div>
      </section>

      {rescheduling && (
        <RescheduleModal
          appointment={rescheduling}
          onClose={() => setRescheduling(null)}
          onSaved={async () => {
            setRescheduling(null)
            toast('Turno reprogramado.')
            await load()
          }}
        />
      )}
    </>
  )
}

function RescheduleModal({
  appointment,
  onClose,
  onSaved,
}: {
  appointment: Appointment
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const { toast } = useToast()
  const [services, setServices] = useState<Service[]>([])
  const [barbers, setBarbers] = useState<Barber[]>([])
  const [serviceId, setServiceId] = useState(String(appointment.service.id))
  const [barberId, setBarberId] = useState(String(appointment.barber.id))
  const [calendar, setCalendar] = useState<SlotDay[]>([])
  const [date, setDate] = useState<string | null>(null)
  const [slots, setSlots] = useState<string[]>([])
  const [slot, setSlot] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([api.services(), api.barbers()])
      .then(([servicesResult, barbersResult]) => {
        setServices(servicesResult.data)
        setBarbers(barbersResult.data)
      })
      .catch(() => setError('No pudimos cargar servicios y barberos.'))
      .finally(() => setLoading(false))
  }, [])

  // selected service kept for potential future display; schedule uses serviceId directly
  const barber = barbers.find((item) => String(item.id) === barberId) ?? appointment.barber

  useEffect(() => {
    if (!serviceId || !barber) return
    let alive = true
    setCalendar([])
    setDate(null)

    api
      .calendar(barber.slug, Number(serviceId))
      .then((result) => {
        if (!alive) return
        setCalendar(result.data)
        setDate(result.data.find((day) => day.available)?.date ?? result.data[0]?.date ?? null)
      })
      .catch(() => alive && setCalendar([]))

    return () => {
      alive = false
    }
  }, [serviceId, barber])

  useEffect(() => {
    if (!serviceId || !barber || !date) return
    let alive = true
    setSlots([])
    setSlot(null)

    api
      .availability(barber.slug, Number(serviceId), date)
      .then((result) => {
        if (alive) setSlots(result.slots)
      })
      .catch(() => alive && setSlots([]))

    return () => {
      alive = false
    }
  }, [serviceId, barber, date])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!date || !slot) return

    setSaving(true)
    setError(null)

    try {
      await api.rescheduleAppointment(appointment.code, {
        service_id: Number(serviceId),
        barber_id: Number(barberId),
        date,
        start_time: slot,
      })
      await onSaved()
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos reprogramar el turno.'
      setError(message)
      toast(message, 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/70 p-4 sm:items-center">
      <div
        className="max-h-[90vh] w-full max-w-3xl overflow-y-auto border border-ink/20 bg-paper p-5 sm:p-7"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reschedule-title"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow text-brass">Mover turno</p>
            <h2 id="reschedule-title" className="mt-1 font-display text-2xl font-extrabold tracking-tight">
              Reprogramar {appointment.code}
            </h2>
            <p className="mt-1 text-sm text-ink/55">
              Actual: {formatLongDate(appointment.date)} a las {appointment.start_time} con{' '}
              {appointment.barber.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-ink/50 hover:text-ink"
            aria-label="Cerrar"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        {loading ? (
          <div className="mt-6 h-40 animate-pulse bg-ink/5" />
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-ink/45">
                  Servicio
                </span>
                <select value={serviceId} onChange={(event) => setServiceId(event.target.value)} className="field">
                  {services.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-ink/45">
                  Barbero
                </span>
                <select value={barberId} onChange={(event) => setBarberId(event.target.value)} className="field">
                  {barbers.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div>
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink/45">Nuevo día</p>
              <div className="mt-2 flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                {calendar.map((day) => (
                  <button
                    key={day.date}
                    type="button"
                    disabled={!day.available}
                    onClick={() => setDate(day.date)}
                    className={`shrink-0 border px-3 py-2 text-left font-mono text-[10px] transition-colors ${
                      date === day.date
                        ? 'border-ink bg-ink text-bone'
                        : day.available
                          ? 'border-ink/20 hover:border-ink'
                          : 'cursor-not-allowed border-ink/10 text-ink/25'
                    }`}
                  >
                    {weekdayLong(day.date)}
                    <span className="ml-1 text-[9px] opacity-70">{formatShortDate(day.date)}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink/45">Horario disponible</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {!slots.length && (
                  <p className="text-sm text-ink/45">No hay horarios disponibles para ese día.</p>
                )}
                {slots.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setSlot(item)}
                    className={`border px-3 py-2 font-mono text-[11px] transition-colors ${
                      slot === item ? 'border-ink bg-ink text-bone' : 'border-ink/20 hover:border-ink'
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            {error && <p className="text-sm text-red-700">{error}</p>}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-ink/10 pt-4">
              <button type="button" onClick={onClose} className="btn-outline">
                Cancelar
              </button>
              <button type="submit" disabled={!date || !slot || saving} className="btn-solid disabled:opacity-50">
                <ArrowPathIcon className={`h-3.5 w-3.5 ${saving ? 'animate-spin' : ''}`} />
                {saving ? 'Guardando…' : 'Guardar nuevo horario'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
