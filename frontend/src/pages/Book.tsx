import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon } from '@heroicons/react/24/outline'
import { QRCodeSVG } from 'qrcode.react'
import { api, ApiError } from '../lib/api'
import { durationLabel, formatDate, formatLongDate, formatMoney, weekdayShort } from '../lib/format'
import { PhoneInput } from '../components/PhoneInput'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { Reveal } from '../components/Reveal'
import { AuthForm } from '../components/AuthForm'
import { AddToCalendar } from '../components/AddToCalendar'
import type { Appointment, Barber, Service, SlotDay } from '../types'
import { useSettings } from '../context/SettingsContext'
import { fillTokens, waLink } from '../data/site'

const steps = ['Servicio', 'Barbero', 'Fecha y hora', 'Tus datos']

export function Book() {
  const [params] = useSearchParams()
  const { user } = useAuth()
  const { settings } = useSettings()
  // El equipo reserva sin seña (mismo criterio que el backend).
  const isStaff = !!user?.permissions?.some((p) => p === '*' || p === 'appointments.manage')
  const depositCents = isStaff ? 0 : settings.policies?.deposit_cents ?? 0
  const { toast } = useToast()
  const { site } = useSettings()

  const [services, setServices] = useState<Service[]>([])
  const [servicesLoaded, setServicesLoaded] = useState(false)
  const [barbers, setBarbers] = useState<Barber[]>([])
  const [step, setStep] = useState(1)
  const [service, setService] = useState<Service | null>(null)
  const [barber, setBarber] = useState<Barber | null>(null)
  const [calendar, setCalendar] = useState<SlotDay[]>([])
  const [date, setDate] = useState<string | null>(null)
  const [slots, setSlots] = useState<string[]>([])
  const [slot, setSlot] = useState<string | null>(null)
  const [form, setForm] = useState({ customer_name: '', customer_phone: '', customer_email: '', notes: '' })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<BookingResult | null>(null)
  const preselected = useRef(false)

  useEffect(() => {
    api
      .services()
      .then((data) => setServices(data.data))
      .catch(() => setError('No pudimos cargar los servicios.'))
      .finally(() => setServicesLoaded(true))
    api.barbers().then((data) => setBarbers(data.data)).catch(() => setError('No pudimos cargar los barberos.'))
  }, [])

  // Preselección por query string (?service=slug&barber=slug)
  useEffect(() => {
    if (preselected.current || !services.length || !barbers.length) return

    const serviceSlug = params.get('service')
    const barberSlug = params.get('barber')
    const foundService = serviceSlug ? services.find((item) => item.slug === serviceSlug) ?? null : null
    const foundBarber = barberSlug ? barbers.find((item) => item.slug === barberSlug) ?? null : null

    if (foundService) setService(foundService)
    if (foundBarber) setBarber(foundBarber)
    if (foundService && foundBarber) setStep(3)
    else if (foundService) setStep(2)

    preselected.current = true
  }, [services, barbers, params])

  useEffect(() => {
    if (!service || !barber) return
    let alive = true

    api
      .calendar(barber.slug, service.id)
      .then((data) => {
        if (!alive) return
        setCalendar(data.data)
        // ?date= (p. ej. desde el aviso de la lista de espera) si está en el calendario.
        const wanted = params.get('date')
        const fromLink = wanted ? data.data.find((day) => day.date === wanted && (day.available || day.works)) : undefined
        const firstAvailable = data.data.find((day) => day.available)
        setDate(fromLink?.date ?? firstAvailable?.date ?? data.data[0]?.date ?? null)
      })
      .catch(() => alive && setCalendar([]))

    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service, barber])

  useEffect(() => {
    if (!service || !barber || !date) return
    let alive = true

    setSlots([])
    setSlot(null)

    api
      .availability(barber.slug, service.id, date)
      .then((data) => {
        if (alive) setSlots(data.slots)
      })
      .catch(() => alive && setSlots([]))

    return () => {
      alive = false
    }
  }, [service, barber, date])

  useEffect(() => {
    // El equipo reserva para un cliente: no se completan los datos con los de su propia cuenta.
    if (!user || isStaff) return
    setForm((current) => ({
      customer_name: current.customer_name || user.name,
      customer_phone: current.customer_phone || user.phone || '',
      customer_email: current.customer_email || user.email,
      notes: current.notes,
    }))
  }, [user, isStaff])

  const canGo = useMemo(
    () => [
      Boolean(service),
      Boolean(service && barber),
      Boolean(service && barber && date && slot),
      Boolean(service && barber && date && slot),
    ],
    [service, barber, date, slot],
  )

  const goTo = useCallback(
    (target: number) => {
      if (target > 1 && !service) return
      if (target > 2 && !barber) return
      if (target > 3 && !slot) return
      setStep(target)
      window.scrollTo({ top: 140, behavior: 'smooth' })
    },
    [service, barber, slot],
  )

  const submit = async (event: FormEvent) => {
    event.preventDefault()

    if (!service || !barber || !date || !slot) return

    setSubmitting(true)
    setError(null)

    try {
      const data = await api.createAppointment({
        service_id: service.id,
        barber_id: barber.id,
        date,
        start_time: slot,
        customer_name: form.customer_name,
        customer_phone: form.customer_phone,
        customer_email: form.customer_email || undefined,
        notes: form.notes || undefined,
      })

      if (data.deposit) {
        // Seña en línea: el lugar queda apartado y se paga en Recurrente. Al volver,
        // /turno/{token} confirma el pago con el servidor.
        toast(data.message)
        window.location.assign(data.deposit.checkout_url)
        return
      }

      setResult({
        appointment: data.appointment,
        points: data.points_to_earn,
        manageToken: data.manage_token,
        staff: isStaff ? { account: data.customer_account ?? null } : undefined,
      })
      toast('¡Reserva confirmada!')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos confirmar la reserva.'
      setError(message)
      toast(message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  if (result) {
    return <Success result={result} />
  }

  return (
    <div className="bg-bone pb-20">
      <header className="bg-ink pb-12 pt-28 text-bone sm:pb-14 sm:pt-36">
        <div className="container-x">
          <p className="eyebrow text-brass">Reservar · en línea</p>
          <h1 className="mt-4 font-display text-headline font-extrabold">
            Elegí tu silla
            <span className="ml-3 inline-block font-script text-[0.62em] font-normal tracking-normal text-brass">
              sin llamadas
            </span>
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-bone/60">
            Cuatro pasos y quedás agendado. Reservás con tu cuenta y el corte suma puntos automáticamente al
            escanear tu QR.
          </p>
        </div>
      </header>

      <div className="container-x -mt-6">
        <div className="border border-ink/10 bg-paper shadow-sm">
          <ol className="grid grid-cols-2 divide-x divide-y divide-ink/10 sm:grid-cols-4 sm:divide-y-0">
            {steps.map((label, index) => {
              const number = index + 1
              const active = step === number
              const done = step > number

              return (
                <li key={label}>
                  <button
                    type="button"
                    onClick={() => goTo(number)}
                    disabled={number > 1 && !canGo[number - 2]}
                    className={`flex w-full items-center gap-3 px-4 py-4 text-left transition-colors sm:px-5 ${
                      active ? 'bg-ink text-bone' : done ? 'text-ink' : 'text-ink/40'
                    } disabled:cursor-not-allowed disabled:opacity-40`}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-[10px] ${
                        active
                          ? 'border-brass bg-brass text-ink'
                          : done
                            ? 'border-ink bg-ink text-bone'
                            : 'border-current'
                      }`}
                    >
                      {done ? <CheckIcon className="h-3 w-3" /> : `0${number}`}
                    </span>
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em]">{label}</span>
                  </button>
                </li>
              )
            })}
          </ol>
        </div>

        {/* minmax(0,1fr) y min-w-0: sin esto la tira de 30 días estiraba la columna y la
            página se desbordaba hacia la derecha (en celular no se veían los horarios). */}
        <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0">
            {step === 1 && (
              <Reveal>
                <h2 className="font-display text-2xl font-extrabold tracking-tight">¿Qué te vas a hacer?</h2>
                <p className="mt-2 text-sm text-ink/50">Elegí un servicio. Después elegís con quién.</p>

                {servicesLoaded && services.length === 0 && !error && (
                  <p className="mt-6 border border-ink/15 bg-paper p-6 text-sm text-ink/60">
                    Todavía no hay servicios para reservar en línea.
                    {site.whatsapp && (
                      <>
                        {' '}
                        <a href={waLink(site.whatsapp)} target="_blank" rel="noreferrer" className="underline">
                          Escribinos por WhatsApp
                        </a>{' '}
                        y te agendamos.
                      </>
                    )}
                  </p>
                )}

                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  {services.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setService(item)
                        setStep(2)
                      }}
                      className={`border p-4 text-left transition-all ${
                        service?.id === item.id
                          ? 'border-ink bg-ink text-bone'
                          : 'border-ink/15 bg-paper hover:border-ink/50'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 className="font-display text-base font-semibold leading-tight">{item.name}</h3>
                        <span className="shrink-0 font-mono text-[12px]">{formatMoney(item.price_cents)}</span>
                      </div>
                      <p className={`mt-2 text-xs leading-relaxed ${service?.id === item.id ? 'text-bone/60' : 'text-ink/50'}`}>
                        {item.description}
                      </p>
                      <div className={`mt-3 flex gap-3 font-mono text-[9px] uppercase tracking-[0.12em] ${service?.id === item.id ? 'text-brass' : 'text-ink/40'}`}>
                        <span>{durationLabel(item.duration_min)}</span>
                        <span>+{Math.floor(item.price_cents / 100)} pts</span>
                      </div>
                    </button>
                  ))}
                </div>
              </Reveal>
            )}

            {step === 2 && (
              <Reveal>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-2xl font-extrabold tracking-tight">¿Con quién?</h2>
                    <p className="mt-2 text-sm text-ink/50">Todos hacen de todo. Elegí por estilo.</p>
                  </div>
                  <button type="button" onClick={() => goTo(1)} className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink/50 hover:text-ink">
                    ← Cambiar servicio
                  </button>
                </div>

                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  {barbers.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setBarber(item)
                        setStep(3)
                      }}
                      className={`group flex items-center gap-4 border p-3 text-left transition-all ${
                        barber?.id === item.id
                          ? 'border-ink bg-ink text-bone'
                          : 'border-ink/15 bg-paper hover:border-ink/50'
                      }`}
                    >
                      <img
                        src={item.photo_url}
                        alt={item.name}
                        className="h-20 w-16 shrink-0 object-cover grayscale"
                        loading="lazy"
                      />
                      <div>
                        <h3 className="font-display text-base font-semibold leading-tight">{item.name}</h3>
                        <p className={`mt-1 font-mono text-[9px] uppercase tracking-[0.12em] ${barber?.id === item.id ? 'text-brass' : 'text-ink/40'}`}>
                          {item.title}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </Reveal>
            )}

            {step === 3 && (
              <Reveal>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-2xl font-extrabold tracking-tight">¿Cuándo?</h2>
                    <p className="mt-2 text-sm text-ink/50">Hora de Guatemala. Los espacios se actualizan en vivo.</p>
                  </div>
                  <button type="button" onClick={() => goTo(2)} className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink/50 hover:text-ink">
                    ← Cambiar barbero
                  </button>
                </div>

                <div className="mt-6 -mx-1 flex gap-2 overflow-x-auto px-1 pb-2 no-scrollbar">
                  {calendar.map((day) => (
                    <button
                      key={day.date}
                      type="button"
                      disabled={!day.available && !day.works}
                      title={day.closed ? 'Cerrado' : !day.available && day.works ? 'Lleno: podés anotarte en la lista de espera' : undefined}
                      onClick={() => setDate(day.date)}
                      className={`w-[78px] shrink-0 border px-2 py-3 text-center transition-colors ${
                        date === day.date
                          ? 'border-ink bg-ink text-bone'
                          : day.available
                            ? 'border-ink/15 bg-paper hover:border-ink/50'
                            : day.works
                              ? 'border-dashed border-ink/20 bg-transparent text-ink/45 hover:border-ink/50'
                              : 'cursor-not-allowed border-ink/8 bg-transparent text-ink/25'
                      }`}
                    >
                      <span className="block font-mono text-[9px] uppercase tracking-[0.1em] opacity-60">
                        {weekdayShort(day.date)}
                      </span>
                      <span className="mt-1 block font-display text-lg font-bold leading-none">
                        {day.date.slice(8, 10)}
                      </span>
                      <span className="mt-1 block font-mono text-[8px] uppercase tracking-[0.1em] opacity-50">
                        {day.closed ? 'cerrado' : formatDate(day.date).slice(3)}
                      </span>
                    </button>
                  ))}
                </div>

                <div className="mt-7">
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink/45">
                    {date ? formatLongDate(date) : 'Elegí un día'}
                  </p>

                  {slots.length > 0 ? (
                    <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
                      {slots.map((time) => (
                        <button
                          key={time}
                          type="button"
                          onClick={() => setSlot(time)}
                          className={`border py-3 font-mono text-[11px] transition-colors ${
                            slot === time
                              ? 'border-ink bg-ink text-bone'
                              : 'border-ink/15 bg-paper hover:border-ink'
                          }`}
                        >
                          {time}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-3 border border-ink/10 bg-paper p-4 text-sm text-ink/60">
                      <p>No quedan espacios ese día. Probá con otra fecha u otro barbero, o anotate en la lista de espera.</p>
                      {service && barber && date && (
                        <WaitlistJoin
                          key={`${service.id}-${barber.id}-${date}`}
                          serviceId={service.id}
                          barberId={barber.id}
                          barberName={barber.name}
                          date={date}
                          defaults={{ name: form.customer_name, phone: form.customer_phone, email: form.customer_email }}
                        />
                      )}
                    </div>
                  )}
                </div>

                {slot && (
                  <button type="button" onClick={() => goTo(4)} className="btn-solid mt-8">
                    Continuar
                    <ArrowRightIcon className="h-3.5 w-3.5" />
                  </button>
                )}
              </Reveal>
            )}

            {step === 4 && (
              <Reveal>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-2xl font-extrabold tracking-tight">Tus datos</h2>
                    <p className="mt-2 text-sm text-ink/50">Solo lo necesario para confirmar el turno.</p>
                  </div>
                  <button type="button" onClick={() => goTo(3)} className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink/50 hover:text-ink">
                    ← Cambiar hora
                  </button>
                </div>

                {!user ? (
                  // Reservar pide cuenta: así el turno queda a tu nombre y el QR te suma puntos.
                  // El horario elegido se mantiene mientras entrás o te registrás.
                  <div className="mt-6 space-y-4">
                    <div className="border border-brass/50 bg-brass/10 p-4 text-sm leading-relaxed text-ink/70">
                      <strong>Entrá o creá tu cuenta para confirmar.</strong> Tu turno queda guardado a tu nombre, ves
                      tu QR en Mi cuenta y cada corte suma puntos. Tu horario sigue elegido.
                    </div>
                    <AuthForm />
                  </div>
                ) : (
                <form onSubmit={submit} className="mt-6 space-y-4">
                  {isStaff && (
                    <div className="border border-brass/50 bg-brass/10 p-4 text-sm leading-relaxed text-ink/70">
                      <strong>Reservás para un cliente.</strong> Escribí el correo o el teléfono de su cuenta: así el turno
                      aparece en su Mi cuenta y los puntos se le suman a él. Si no tiene cuenta, el turno no suma puntos.
                    </div>
                  )}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-ink/50">
                        Nombre completo *
                      </span>
                      <input
                        required
                        value={form.customer_name}
                        onChange={(event) => setForm({ ...form, customer_name: event.target.value })}
                        className="field"
                        placeholder="Nombre y apellido"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-ink/50">
                        Teléfono / WhatsApp *
                      </span>
                      <PhoneInput
                        required
                        value={form.customer_phone}
                        onChange={(value) => setForm({ ...form, customer_phone: value })}
                      />
                    </label>
                  </div>

                  <label className="block">
                    <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-ink/50">
                      Correo (opcional)
                    </span>
                    <input
                      type="email"
                      value={form.customer_email}
                      onChange={(event) => setForm({ ...form, customer_email: event.target.value })}
                      className="field"
                      placeholder="vos@correo.com"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-ink/50">
                      Nota para el barbero (opcional)
                    </span>
                    <textarea
                      rows={3}
                      value={form.notes}
                      onChange={(event) => setForm({ ...form, notes: event.target.value })}
                      className="field resize-none"
                      placeholder="Referencias del corte, alergias, lo que sea."
                    />
                  </label>

                  {error && <p className="border border-red-900/20 bg-red-50 p-3 text-sm text-red-800">{error}</p>}

                  {depositCents > 0 && (
                    <div className="border border-brass/40 bg-brass/10 p-3 text-sm text-ink/70">
                      Para confirmar el turno pagás una seña de <strong>{formatMoney(depositCents)}</strong> en línea (tarjeta).
                      Se descuenta del total. Si no la pagás en unos minutos, el horario se libera.
                    </div>
                  )}

                  <button type="submit" disabled={submitting} className="btn-solid w-full sm:w-auto disabled:opacity-50">
                    {submitting ? 'Confirmando…' : depositCents > 0 ? `Pagar seña de ${formatMoney(depositCents)}` : 'Confirmar reserva'}
                    <ArrowRightIcon className="h-3.5 w-3.5" />
                  </button>

                  <p className="text-[11px] leading-relaxed text-ink/40">
                    Al confirmar aceptás nuestra política de reservas. Cancelá o reprogramá sin costo hasta{' '}
                    {site.cancellationHours} horas antes.
                  </p>
                </form>
                )}
              </Reveal>
            )}
          </div>

          <aside className="h-fit border border-ink/15 bg-paper p-5 lg:sticky lg:top-28">
            <p className="eyebrow text-brass">Tu reserva</p>

            <div className="mt-4 space-y-4 divide-y divide-ink/10">
              <SummaryLine label="Servicio" value={service?.name} detail={service ? formatMoney(service.price_cents) : undefined} />
              <SummaryLine label="Barbero" value={barber?.name} detail={barber?.title.split('·')[0]} />
              <SummaryLine
                label="Fecha"
                value={date ? formatLongDate(date) : undefined}
                detail={slot ? `${slot} h · ${date ? formatDate(date) : ''}` : undefined}
              />
            </div>

            <div className="mt-4 border-t border-ink/15 pt-4 text-sm">
              <div className="flex justify-between">
                <span className="text-ink/50">Duración</span>
                <span className="font-mono text-[12px]">{service ? durationLabel(service.duration_min) : '—'}</span>
              </div>
              <div className="mt-1.5 flex justify-between">
                <span className="text-ink/50">Puntos</span>
                <span className="font-mono text-[12px] text-brass">
                  {service ? `+${Math.floor(service.price_cents / 100) * site.pointsPerQuetzal}` : '—'}
                </span>
              </div>
              <div className="mt-3 flex items-baseline justify-between border-t border-ink/10 pt-3">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em]">Total</span>
                <span className="font-display text-xl font-extrabold">
                  {service ? formatMoney(service.price_cents) : '—'}
                </span>
              </div>
            </div>

            <p className="mt-4 text-[11px] leading-relaxed text-ink/40">
              Pagás en el studio: efectivo, tarjeta o transferencia. El precio no cambia.
            </p>

            {step > 1 && (
              <button type="button" onClick={() => goTo(step - 1)} className="mt-4 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-ink/50 hover:text-ink">
                <ArrowLeftIcon className="h-3 w-3" />
                Atrás
              </button>
            )}
          </aside>
        </div>
      </div>
    </div>
  )
}

function SummaryLine({ label, value, detail }: { label: string; value?: string; detail?: string }) {
  return (
    <div className="pt-3 first:pt-0">
      <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink/40">{label}</p>
      <div className="mt-1 flex items-baseline justify-between gap-3">
        <p className={`text-sm ${value ? 'font-medium' : 'text-ink/30'}`}>{value ?? 'Sin elegir'}</p>
        {detail && <p className="shrink-0 font-mono text-[10px] text-ink/40">{detail}</p>}
      </div>
    </div>
  )
}

type BookingResult = {
  appointment: Appointment
  points: number
  manageToken: string
  /** Solo si reservó alguien del equipo: a qué cuenta de cliente quedó vinculado. */
  staff?: { account: { name: string; email: string } | null }
}

function Success({ result }: { result: BookingResult }) {
  const { appointment, points, manageToken, staff } = result
  const { site } = useSettings()
  const waMessage = `Hola ${site.name}, confirmo mi turno ${appointment.code} el ${formatLongDate(appointment.date)} a las ${appointment.start_time}.`

  return (
    <div className="bg-bone pb-20">
      <header className="bg-ink pb-12 pt-28 text-bone sm:pt-36">
        <div className="container-x">
          <p className="eyebrow text-brass">Reserva confirmada</p>
          <h1 className="mt-4 font-display text-headline font-extrabold">
            {site.pages.booking_title || 'Reserva lista'}
            {site.pages.booking_script && (
              <span className="ml-3 inline-block font-script text-[0.62em] font-normal tracking-normal text-brass">
                {fillTokens(site.pages.booking_script, site)}
              </span>
            )}
          </h1>
        </div>
      </header>

      <div className="container-x -mt-6">
        <div className="grid gap-8 border border-ink/10 bg-paper p-6 sm:p-8 lg:grid-cols-[1fr_280px]">
          <div>
            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
              <div>
                <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-ink/40">Código de turno</p>
                <p className="font-mono text-3xl tracking-[0.1em]">{appointment.code}</p>
              </div>
              <span className="border border-emerald-700/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.14em] text-emerald-800">
                Confirmado
              </span>
            </div>

            <dl className="mt-8 grid gap-x-8 gap-y-5 border-t border-ink/10 pt-6 sm:grid-cols-2">
              <div>
                <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink/40">Servicio</dt>
                <dd className="mt-1 text-sm font-medium">{appointment.service.name}</dd>
                <dd className="font-mono text-[11px] text-ink/50">{formatMoney(appointment.price_cents)}</dd>
              </div>
              <div>
                <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink/40">Barbero</dt>
                <dd className="mt-1 text-sm font-medium">{appointment.barber.name}</dd>
              </div>
              <div>
                <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink/40">Fecha</dt>
                <dd className="mt-1 text-sm font-medium">{formatLongDate(appointment.date)}</dd>
              </div>
              <div>
                <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink/40">Hora</dt>
                <dd className="mt-1 text-sm font-medium">
                  {appointment.start_time} – {appointment.end_time}
                </dd>
              </div>
            </dl>

            {staff ? (
              <div className="mt-6 border border-brass/40 bg-brass/10 p-4 text-sm leading-relaxed text-ink/70">
                {staff.account ? (
                  <>
                    Turno vinculado a la cuenta de <strong>{staff.account.name}</strong> ({staff.account.email}). Lo ve en
                    su Mi cuenta y al validar el QR se le acreditan <strong>{points} puntos</strong>.
                  </>
                ) : (
                  <>
                    No encontramos una cuenta de cliente con ese correo o teléfono: el turno <strong>no suma puntos</strong>.
                    Si el cliente se registra con ese teléfono o correo antes del corte, se le acreditan al validar.
                  </>
                )}
              </div>
            ) : (
              <div className="mt-6 border border-brass/40 bg-brass/10 p-4 text-sm leading-relaxed text-ink/70">
                Guardá el código. Cuando termines el corte, mostrale el QR desde{' '}
                <Link to="/cuenta" className="font-medium underline underline-offset-4">
                  Mi cuenta
                </Link>{' '}
                y se acreditan <strong>{points} puntos</strong>.
              </div>
            )}

            <div className="mt-6 space-y-3 border border-ink/10 p-4">
              <AddToCalendar appointment={appointment} manageToken={manageToken} />
              <p className="text-xs text-ink/55">
                Con este enlace podés ver o cancelar el turno sin iniciar sesión (también te llega por WhatsApp o correo):{' '}
                <Link to={`/turno/${manageToken}`} className="font-medium underline underline-offset-4">
                  ver mi turno
                </Link>
              </p>
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              {site.whatsapp && (
                <a
                  href={waLink(site.whatsapp, waMessage)}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-solid"
                >
                  Avisar por WhatsApp
                </a>
              )}
              <Link to="/cuenta" className="btn-outline">
                Ver mi QR
              </Link>
              <Link to="/" className="btn-outline">
                Volver al inicio
              </Link>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center border-t border-ink/10 pt-8 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-ink/40">Tu QR de check-in</p>
            <div className="mt-4 bg-white p-4">
              <QRCodeSVG value={appointment.code} size={190} level="M" />
            </div>
            <p className="mt-4 text-center text-[11px] leading-relaxed text-ink/45">
              Mostralo al barbero cuando te sentés. Sin QR, el turno igual vale.
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-4 border border-ink/10 bg-bone p-6 sm:grid-cols-3">
          {[
            ['Llegá 5 min antes', 'Si venís tarde, el turno se acorta para no atrasar al siguiente.'],
            [
              '¿No podés venir?',
              `Cancelalo desde el enlace del turno o desde Mi cuenta hasta ${site.cancellationHours} horas antes, sin costo.`,
            ],
            ['Traé referencias', 'Foto, idea o nada: el barbero te asesora igual.'],
          ].map(([title, text]) => (
            <div key={title}>
              <p className="font-display text-sm font-semibold">{title}</p>
              <p className="mt-1 text-xs leading-relaxed text-ink/50">{text}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Anotarse en la lista de espera de un día lleno. */
function WaitlistJoin({
  serviceId,
  barberId,
  barberName,
  date,
  defaults,
}: {
  serviceId: number
  barberId: number
  barberName: string
  date: string
  defaults: { name: string; phone: string; email: string }
}) {
  const [open, setOpen] = useState(false)
  const [anyBarber, setAnyBarber] = useState(false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [name, setName] = useState(defaults.name)
  const [phone, setPhone] = useState(defaults.phone)
  const [email, setEmail] = useState(defaults.email)
  const [state, setState] = useState<{ tone: 'ok' | 'error'; message: string } | null>(null)
  const [busy, setBusy] = useState(false)

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-outline mt-3 text-[10px]">
        Anotarme en la lista de espera
      </button>
    )
  }

  if (state?.tone === 'ok') {
    return <p className="mt-3 border border-emerald-700/30 bg-emerald-500/10 p-3 text-emerald-800">{state.message}</p>
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setState(null)
    try {
      const res = await api.joinWaitlist({
        service_id: serviceId,
        barber_id: anyBarber ? null : barberId,
        date,
        time_from: from || undefined,
        time_to: to || undefined,
        customer_name: name,
        customer_phone: phone,
        customer_email: email || undefined,
      })
      setState({ tone: 'ok', message: res.message })
    } catch (cause) {
      setState({ tone: 'error', message: cause instanceof ApiError ? cause.firstError() : 'No pudimos anotarte. Probá de nuevo.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="eyebrow mb-1.5 block">Nombre</span>
          <input required value={name} onChange={(e) => setName(e.target.value)} className="field" />
        </label>
        <label className="block">
          <span className="eyebrow mb-1.5 block">WhatsApp</span>
          <PhoneInput required value={phone} onChange={setPhone} />
        </label>
        <label className="block">
          <span className="eyebrow mb-1.5 block">Desde (opcional)</span>
          <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} className="field" />
        </label>
        <label className="block">
          <span className="eyebrow mb-1.5 block">Hasta (opcional)</span>
          <input type="time" value={to} onChange={(e) => setTo(e.target.value)} className="field" />
        </label>
        <label className="block sm:col-span-2">
          <span className="eyebrow mb-1.5 block">Correo (opcional)</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="field" />
        </label>
      </div>
      <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" checked={anyBarber} onChange={(e) => setAnyBarber(e.target.checked)} />
        Me sirve cualquier barbero (no solo {barberName})
      </label>
      {state?.tone === 'error' && <p className="text-xs text-red-700">{state.message}</p>}
      <button type="submit" disabled={busy} className="btn-solid text-[10px] disabled:opacity-50">
        {busy ? 'Anotando…' : 'Avisarme si se libera'}
      </button>
    </form>
  )
}
