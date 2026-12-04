// Admin · AppointmentsTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowPathIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { NoShowBadge } from '../../components/NoShowBadge'
import { api, ApiError } from '../../lib/api'
import { formatDate, formatLongDate, formatMoney, paymentLabels, statusLabel } from '../../lib/format'
import type { AdminAppointment, AdminAppointmentList, AppointmentStatus } from '../../types'
import { BarberBlocksPanel } from './TeamTab'
import { WaitlistPanel } from './WaitlistPanel'
import { ClosuresPanel } from './ClosuresPanel'
import { Card, EmptyState, Field, LoadingRows, SectionHeader, Select, TextArea } from './ui'
import { formatPhone } from '../../lib/phone'
import type { SearchFocus } from './AdminSearch'

export const appointmentStatuses: AppointmentStatus[] = ['pending', 'confirmed', 'completed', 'cancelled', 'no_show']

export function DayAgenda({ date, appointments, barbers }: { date: string; appointments: AdminAppointment[]; barbers: { id: number; name: string }[] }) {
  const cols = barbers.length ? barbers : [{ id: 0, name: 'Sin barbero' }]
  const byBarber = (id: number) => appointments.filter((a) => (a.barber_id || 0) === id).sort((a, b) => a.start_time.localeCompare(b.start_time))
  return (
    <div className="space-y-3">
      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-bone/40">{formatDate(date)} · {appointments.length} cita(s)</p>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {cols.map((b) => {
          const items = b.id === 0 ? appointments.filter((a) => !a.barber_id) : byBarber(b.id)
          if (barbers.length && items.length === 0) return null
          return (
            <div key={b.id} className="border border-bone/10">
              <div className="border-b border-bone/10 px-3 py-2 font-mono text-[9px] uppercase tracking-[0.14em] text-brass">{b.name}</div>
              <div className="space-y-2 p-3">
                {items.length === 0 ? <p className="text-xs text-bone/35">Sin citas</p> : items.map((a) => (
                  <div key={a.id} className="border border-bone/10 p-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] text-bone/70">{a.start_time.slice(0,5)}–{a.end_time.slice(0,5)}</span>
                      <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-bone/40">{statusLabel[a.status] ?? a.status}</span>
                    </div>
                    <p className="text-sm">{a.customer_name}</p>
                    <p className="text-[11px] text-bone/45">{a.service?.name || '—'} · {formatMoney(a.price_cents)}</p>
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function WeekAgenda({ from, to, appointments }: { from: string; to: string; appointments: AdminAppointment[] }) {
  const days: string[] = []
  const start = new Date(from + 'T00:00:00')
  for (let i = 0; i < 7; i++) { const d = new Date(start); d.setDate(start.getDate()+i); days.push(d.toLocaleDateString('en-CA')) }
  return (
    <div className="space-y-3">
      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-bone/40">{formatDate(from)} → {formatDate(to)} · {appointments.length} cita(s)</p>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-7">
        {days.map((day) => {
          const items = appointments.filter((a) => a.date === day).sort((a,b) => a.start_time.localeCompare(b.start_time))
          return (
            <div key={day} className="border border-bone/10">
              <div className="border-b border-bone/10 px-3 py-2">
                <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-brass">{formatLongDate(day)}</p>
                <p className="text-[10px] text-bone/40">{items.length} cita(s)</p>
              </div>
              <div className="space-y-2 p-2">
                {items.length === 0 ? <p className="text-[11px] text-bone/30">—</p> : items.map((a) => (
                  <div key={a.id} className="border border-bone/10 p-2">
                    <p className="font-mono text-[9px] text-bone/55">{a.start_time.slice(0,5)} {a.barber?.name ? `· ${a.barber.name}` : ''}</p>
                    <p className="text-[11px]">{a.customer_name}</p>
                    <p className="text-[10px] text-bone/40">{statusLabel[a.status] ?? a.status}</p>
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function AppointmentsTab({ focus }: { focus?: SearchFocus | null } = {}) {
  const { toast } = useToast()
  const [viewMode, setViewMode] = useState<'list' | 'day' | 'week'>('list')
  const [calDate, setCalDate] = useState(() => new Date().toLocaleDateString('en-CA'))
  const [calData, setCalData] = useState<AdminAppointment[]>([])
  const [calLoading, setCalLoading] = useState(false)
  const [result, setResult] = useState<AdminAppointmentList | null>(null)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [filters, setFilters] = useState({ date: '', status: '', barber_id: '', q: '' })
  const [busyId, setBusyId] = useState<number | null>(null)
  const [editing, setEditing] = useState<Record<number, { status: AppointmentStatus; notes: string }>>({})
  const [reschedule, setReschedule] = useState<Record<number, { open: boolean; service_id: string; barber_id: string; date: string; start_time: string; slots: string[]; loadingSlots: boolean }>>({})

  const load = useCallback(async (nextPage = page, f = filters) => {
    setLoading(true)
    try {
      const data = await api.admin.appointments({
        page: nextPage,
        per_page: 20,
        date: f.date || undefined,
        status: f.status || undefined,
        barber_id: f.barber_id ? Number(f.barber_id) : undefined,
        q: f.q || undefined,
      })
      setResult(data)
      setPage(nextPage)
      const edits: Record<number, { status: AppointmentStatus; notes: string }> = {}
      for (const appt of data.data) edits[appt.id] = { status: appt.status, notes: appt.notes ?? '' }
      setEditing((prev) => ({ ...edits, ...Object.fromEntries(Object.keys(prev).filter((k) => data.data.some((a) => a.id === Number(k))).map((k) => [Number(k), prev[Number(k)]])) }))
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar las citas.', 'error')
    } finally {
      setLoading(false)
    }
  }, [filters, page, toast])

  useEffect(() => {
    // Si se llegó desde el buscador global, el efecto de abajo hace la primera carga.
    if (!focus) void load(1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Llegada desde el buscador global: lista filtrada por el código de la cita (o el texto
  // buscado), sin fecha ni estado para que no quede escondida.
  useEffect(() => {
    if (!focus) return
    const next = { date: '', status: '', barber_id: '', q: focus.code ?? focus.q ?? '' }
    setViewMode('list')
    setFilters(next)
    void load(1, next)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus])

  const weekRange = useMemo(() => {
    const d = new Date(calDate + 'T00:00:00')
    const day = d.getDay()
    const diff = day === 0 ? -6 : 1 - day
    const monday = new Date(d); monday.setDate(d.getDate() + diff)
    const sunday = new Date(monday); sunday.setDate(monday.getDate() + 6)
    const fmt = (x: Date) => x.toLocaleDateString('en-CA')
    return { from: fmt(monday), to: fmt(sunday) }
  }, [calDate])

  const loadCalendar = useCallback(async () => {
    if (viewMode === 'list') return
    setCalLoading(true)
    try {
      const params: Record<string, string | number | undefined> = { per_page: 100, page: 1 }
      if (filters.status) params.status = filters.status
      if (filters.barber_id) params.barber_id = Number(filters.barber_id)
      if (filters.q) params.q = filters.q
      if (viewMode === 'day') { params.date_from = calDate; params.date_to = calDate }
      else { params.date_from = weekRange.from; params.date_to = weekRange.to }
      const data = await api.admin.appointments(params)
      setCalData(data.data)
      setResult((prev) => prev ?? data)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar la agenda.', 'error')
    } finally {
      setCalLoading(false)
    }
  }, [viewMode, calDate, weekRange.from, weekRange.to, filters.status, filters.barber_id, filters.q, toast])

  useEffect(() => {
    void loadCalendar()
  }, [loadCalendar])

  const applyFilters = (event: FormEvent) => {
    event.preventDefault()
    void load(1)
  }

  const save = async (appt: AdminAppointment) => {
    const draft = editing[appt.id]
    if (!draft) return
    setBusyId(appt.id)
    try {
      const res = await api.admin.updateAppointment(appt.id, { status: draft.status, notes: draft.notes })
      toast(res.message)
      await load(page)
      if (viewMode !== 'list') void loadCalendar()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos actualizar la cita.', 'error')
    } finally {
      setBusyId(null)
    }
  }

  const quickStatus = async (appt: AdminAppointment, status: AppointmentStatus) => {
    setBusyId(appt.id)
    try {
      const res = await api.admin.updateAppointment(appt.id, { status })
      toast(res.message)
      await load(page)
      if (viewMode !== 'list') void loadCalendar()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos actualizar la cita.', 'error')
    } finally {
      setBusyId(null)
    }
  }

  const toggleReschedule = (appt: AdminAppointment) => {
    setReschedule((prev) => {
      const cur = prev[appt.id]
      if (cur?.open) return { ...prev, [appt.id]: { ...cur, open: false } }
      return {
        ...prev,
        [appt.id]: {
          open: true,
          service_id: String(appt.service_id),
          barber_id: String(appt.barber_id),
          date: appt.date,
          start_time: appt.start_time.slice(0, 5),
          slots: [],
          loadingSlots: false,
        },
      }
    })
  }

  const loadSlots = async (appt: AdminAppointment) => {
    const draft = reschedule[appt.id]
    if (!draft || !result) return
    const barber = result.filters.barbers.find((b) => b.id === Number(draft.barber_id))
    if (!barber) return toast('Seleccioná un barbero.', 'error')
    setReschedule((prev) => ({ ...prev, [appt.id]: { ...draft, loadingSlots: true, slots: [] } }))
    try {
      const data = await api.availability(barber.slug, Number(draft.service_id), draft.date)
      const slots = data.slots || []
      setReschedule((prev) => ({ ...prev, [appt.id]: { ...(prev[appt.id] ?? draft), loadingSlots: false, slots, start_time: slots.includes(draft.start_time) ? draft.start_time : (slots[0] ?? '') } }))
      if (slots.length === 0) toast('No hay horarios disponibles para esa fecha.', 'info')
    } catch (cause) {
      setReschedule((prev) => ({ ...prev, [appt.id]: { ...(prev[appt.id] ?? draft), loadingSlots: false } }))
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar horarios.', 'error')
    }
  }

  const saveReschedule = async (appt: AdminAppointment) => {
    const draft = reschedule[appt.id]
    if (!draft) return
    if (!draft.service_id || !draft.barber_id || !draft.date || !draft.start_time) {
      return toast('Completá servicio, barbero, fecha y horario.', 'error')
    }
    setBusyId(appt.id)
    try {
      const res = await api.admin.updateAppointment(appt.id, {
        service_id: Number(draft.service_id),
        barber_id: Number(draft.barber_id),
        date: draft.date,
        start_time: draft.start_time,
        status: editing[appt.id]?.status,
        notes: editing[appt.id]?.notes,
      })
      toast(res.message)
      setReschedule((prev) => ({ ...prev, [appt.id]: { ...draft, open: false } }))
      await load(page)
      if (viewMode !== 'list') void loadCalendar()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos reprogramar la cita.', 'error')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Citas"
        description="Control global de turnos: filtrar, cambiar estado (incluido no asistió), agregar notas, reprogramar y exportar."
        action={
          <div className="flex flex-wrap gap-2">
            <div className="flex border border-bone/20">
              {([['list','Lista'],['day','Día'],['week','Semana']] as const).map(([k,l]) => (
                <button key={k} type="button" onClick={() => setViewMode(k)} className={`px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] ${viewMode===k ? 'bg-bone text-ink' : 'text-bone/55 hover:text-bone'}`}>{l}</button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void api.admin.exportAppointments({
                date_from: viewMode==='day' ? calDate : viewMode==='week' ? weekRange.from : (filters.date || undefined),
                date_to: viewMode==='day' ? calDate : viewMode==='week' ? weekRange.to : (filters.date || undefined),
                status: filters.status || undefined,
                barber_id: filters.barber_id ? Number(filters.barber_id) : undefined,
              }).catch((e) => toast(e instanceof ApiError ? e.firstError() : 'No pudimos exportar.', 'error'))}
              className="btn-outline-light"
            >
              Exportar CSV
            </button>
            <button type="button" onClick={() => { void load(page); if (viewMode!=='list') void loadCalendar() }} className="btn-outline-light">
              <ArrowPathIcon className={`h-3.5 w-3.5 ${(loading || calLoading) ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>
        }
      />

      {viewMode !== 'list' && (
        <Card title={viewMode === 'day' ? 'Agenda del día' : 'Agenda semanal'} description="Navegá por fecha y revisá la carga por barbero.">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-44"><Field label="Fecha" type="date" value={calDate} onChange={setCalDate} /></div>
            <button type="button" className="btn-outline-light" onClick={() => { const d=new Date(calDate+'T00:00:00'); d.setDate(d.getDate()+(viewMode==='week'?-7:-1)); setCalDate(d.toLocaleDateString('en-CA')) }}>Anterior</button>
            <button type="button" className="btn-outline-light" onClick={() => setCalDate(new Date().toLocaleDateString('en-CA'))}>Hoy</button>
            <button type="button" className="btn-outline-light" onClick={() => { const d=new Date(calDate+'T00:00:00'); d.setDate(d.getDate()+(viewMode==='week'?7:1)); setCalDate(d.toLocaleDateString('en-CA')) }}>Siguiente</button>
            {viewMode === 'week' && <span className="font-mono text-[10px] text-bone/45">{formatDate(weekRange.from)} → {formatDate(weekRange.to)}</span>}
          </div>
        </Card>
      )}

      <Card title="Filtros" description="Buscá por código, cliente o teléfono y acotá por fecha, estado o barbero.">
        <form onSubmit={applyFilters} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Fecha" type="date" value={filters.date} onChange={(value) => setFilters((f) => ({ ...f, date: value }))} />
          <Select
            label="Estado"
            value={filters.status}
            onChange={(value) => setFilters((f) => ({ ...f, status: value }))}
            options={[{ value: '', label: 'Todos' }, ...appointmentStatuses.map((s) => ({ value: s, label: statusLabel[s] ?? s }))]}
          />
          <Select
            label="Barbero"
            value={filters.barber_id}
            onChange={(value) => setFilters((f) => ({ ...f, barber_id: value }))}
            options={[{ value: '', label: 'Todos' }, ...(result?.filters.barbers ?? []).map((b) => ({ value: String(b.id), label: b.name }))]}
          />
          <Field label="Buscar" value={filters.q} onChange={(value) => setFilters((f) => ({ ...f, q: value }))} placeholder="Código, nombre, teléfono" />
          <div className="flex items-end gap-2">
            <button type="submit" className="btn-brass w-full">Filtrar</button>
          </div>
        </form>
      </Card>

      <WaitlistPanel />

      <ClosuresPanel />

      <BarberBlocksPanel barbers={(result?.filters.barbers ?? []).map((b) => ({ id: b.id, name: b.name }))} />

      {viewMode !== 'list' ? (
        calLoading ? <LoadingRows /> : viewMode === 'day' ? (
          <DayAgenda date={calDate} appointments={calData} barbers={(result?.filters.barbers ?? []).map((b) => ({ id: b.id, name: b.name }))} />
        ) : (
          <WeekAgenda from={weekRange.from} to={weekRange.to} appointments={calData} />
        )
      ) : loading && !result ? (
        <LoadingRows />
      ) : !result || result.data.length === 0 ? (
        <EmptyState text="No hay citas con esos filtros." />
      ) : (
        <div className="space-y-3">
          {result.data.map((appt) => {
            const draft = editing[appt.id] ?? { status: appt.status, notes: appt.notes ?? '' }
            const r = reschedule[appt.id]
            const busy = busyId === appt.id
            return (
              <div key={appt.id} className="border border-bone/12 bg-white/[0.02] p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/35">
                      {appt.code} · {formatDate(appt.date)} {appt.start_time}–{appt.end_time}
                    </p>
                    <p className="mt-1 font-display text-lg font-semibold">
                      {appt.customer_name}
                      <NoShowBadge count={appt.customer_no_shows} />
                    </p>
                    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-bone/35">
                      {formatPhone(appt.customer_phone) || '—'} {appt.customer_email ? `· ${appt.customer_email}` : ''} · {appt.barber?.name || '—'} · {appt.service?.name || '—'}
                    </p>
                    <p className="mt-1 text-xs text-bone/45">
                      {formatMoney(appt.price_cents)} · Esperados {appt.points_expected} pts · Acreditados {appt.points_awarded} pts
                      {appt.user ? ` · Cuenta: ${appt.user.name}` : ' · Sin cuenta'}
                    </p>
                    {appt.status === 'completed' && (
                      <p className={`mt-1 text-xs ${appt.paid_at ? 'text-emerald-300/80' : 'text-amber-200/80'}`}>
                        {appt.paid_at
                          ? `Cobrado · ${paymentLabels[appt.payment_method ?? ''] ?? '—'} ${formatMoney(appt.paid_cents ?? 0)}${appt.tip_cents ? ` + propina ${formatMoney(appt.tip_cents)}` : ''}`
                          : 'Sin cobrar · registralo en Caja'}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="border border-bone/20 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/60">
                      {statusLabel[appt.status] ?? appt.status}
                    </span>
                    {appt.status === 'no_show' && appt.auto_closed && (
                      <span className="border border-amber-300/30 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.12em] text-amber-200/80">
                        Cerrada sola · no cuenta como falta
                      </span>
                    )}
                  </div>
                </div>

                {appt.status === 'no_show' && appt.auto_closed && (
                  <p className="mt-3 text-xs leading-relaxed text-bone/45">
                    Quedó pendiente y el sistema la cerró al terminar el día. Si el cliente vino, marcala como completada
                    (se acreditan los puntos). Si de verdad no vino, confirmá la falta.
                  </p>
                )}

                <div className="mt-4 grid gap-3 lg:grid-cols-[220px_1fr_auto]">
                  <Select
                    label="Estado"
                    value={draft.status}
                    onChange={(value) => setEditing((e) => ({ ...e, [appt.id]: { ...draft, status: value as AppointmentStatus } }))}
                    options={appointmentStatuses.map((s) => ({ value: s, label: statusLabel[s] ?? s }))}
                  />
                  <TextArea
                    label="Notas internas"
                    value={draft.notes}
                    onChange={(value) => setEditing((e) => ({ ...e, [appt.id]: { ...draft, notes: value } }))}
                    rows={2}
                  />
                  <div className="flex items-end gap-2">
                    <button type="button" disabled={busy} onClick={() => void save(appt)} className="btn-brass disabled:opacity-40">
                      {busy ? 'Guardando…' : 'Guardar'}
                    </button>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {appt.status !== 'completed' && appt.status !== 'cancelled' && (
                    <>
                      <button type="button" disabled={busy} onClick={() => void quickStatus(appt, 'completed')} className="btn-outline-light text-[9px] disabled:opacity-40">Marcar completada</button>
                      {(appt.status !== 'no_show' || appt.auto_closed) && (
                        <button type="button" disabled={busy} onClick={() => void quickStatus(appt, 'no_show')} className="btn-outline-light text-[9px] disabled:opacity-40">
                          {appt.status === 'no_show' ? 'Confirmar falta' : 'No asistió'}
                        </button>
                      )}
                      <button type="button" disabled={busy} onClick={() => void quickStatus(appt, 'cancelled')} className="btn-outline-light text-[9px] disabled:opacity-40">Cancelar</button>
                    </>
                  )}
                  {(appt.status === 'no_show' || appt.status === 'cancelled') && (
                    <button type="button" disabled={busy} onClick={() => void quickStatus(appt, 'confirmed')} className="btn-outline-light text-[9px] disabled:opacity-40">Reabrir como confirmada</button>
                  )}
                  <button type="button" disabled={busy} onClick={() => toggleReschedule(appt)} className="btn-outline-light text-[9px] disabled:opacity-40">
                    {r?.open ? 'Cerrar reprogramación' : 'Reprogramar'}
                  </button>
                </div>

                {r?.open && (
                  <div className="mt-4 border border-bone/10 bg-black/10 p-4">
                    <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-brass">Reprogramar cita</p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <Select
                        label="Servicio"
                        value={r.service_id}
                        onChange={(value) => setReschedule((prev) => ({ ...prev, [appt.id]: { ...r, service_id: value, slots: [], start_time: '' } }))}
                        options={(result?.filters.services ?? []).map((s) => ({ value: String(s.id), label: s.name }))}
                      />
                      <Select
                        label="Barbero"
                        value={r.barber_id}
                        onChange={(value) => setReschedule((prev) => ({ ...prev, [appt.id]: { ...r, barber_id: value, slots: [], start_time: '' } }))}
                        options={(result?.filters.barbers ?? []).map((b) => ({ value: String(b.id), label: b.name }))}
                      />
                      <Field label="Fecha" type="date" value={r.date} onChange={(value) => setReschedule((prev) => ({ ...prev, [appt.id]: { ...r, date: value, slots: [], start_time: '' } }))} />
                      <div className="flex items-end">
                        <button type="button" disabled={r.loadingSlots || busy} onClick={() => void loadSlots(appt)} className="btn-outline-light w-full disabled:opacity-40">
                          {r.loadingSlots ? 'Cargando…' : 'Ver horarios'}
                        </button>
                      </div>
                    </div>
                    {r.slots.length > 0 && (
                      <div className="mt-3">
                        <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Horarios disponibles</p>
                        <div className="flex flex-wrap gap-2">
                          {r.slots.map((slot) => (
                            <button
                              key={slot}
                              type="button"
                              onClick={() => setReschedule((prev) => ({ ...prev, [appt.id]: { ...r, start_time: slot } }))}
                              className={`border px-3 py-1.5 font-mono text-[10px] ${r.start_time === slot ? 'border-brass bg-brass text-ink' : 'border-bone/20 text-bone/60 hover:border-bone/40'}`}
                            >
                              {slot}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button type="button" disabled={busy || !r.start_time} onClick={() => void saveReschedule(appt)} className="btn-brass disabled:opacity-40">
                        {busy ? 'Guardando…' : 'Guardar reprogramación'}
                      </button>
                      <button type="button" onClick={() => toggleReschedule(appt)} className="btn-outline-light">Cancelar</button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}

          {result.meta.last_page > 1 && (
            <div className="flex items-center justify-between border border-bone/10 p-3 text-sm">
              <span className="text-bone/45">Página {result.meta.current_page} de {result.meta.last_page} · {result.meta.total} citas</span>
              <div className="flex gap-2">
                <button type="button" disabled={page <= 1} onClick={() => void load(page - 1)} className="btn-outline-light text-[9px] disabled:opacity-30">Anterior</button>
                <button type="button" disabled={page >= result.meta.last_page} onClick={() => void load(page + 1)} className="btn-outline-light text-[9px] disabled:opacity-30">Siguiente</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Clientes                                                            */
/* ------------------------------------------------------------------ */
