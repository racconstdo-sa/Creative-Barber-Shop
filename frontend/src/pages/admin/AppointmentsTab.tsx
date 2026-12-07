// Admin · AppointmentsTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { AdjustmentsHorizontalIcon, ArrowPathIcon, ChevronLeftIcon, ChevronRightIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { NoShowBadge } from '../../components/NoShowBadge'
import { api, ApiError } from '../../lib/api'
import { formatDate, formatLongDate, formatMoney, paymentLabels, statusLabel } from '../../lib/format'
import type { AdminAppointment, AdminAppointmentList, AppointmentStatus } from '../../types'
import { BarberBlocksPanel } from './TeamTab'
import { WaitlistPanel } from './WaitlistPanel'
import { ClosuresPanel } from './ClosuresPanel'
import { EmptyState, Field, LoadMore, LoadingRows, Modal, ScrollBox, SectionHeader, Select, SubTabs, TextArea, usePagedList, useRememberedTab } from './ui'
import { formatPhone } from '../../lib/phone'
import type { SearchFocus } from './AdminSearch'

export const appointmentStatuses: AppointmentStatus[] = ['pending', 'confirmed', 'completed', 'cancelled', 'no_show']

type FilterOptions = AdminAppointmentList['filters']

// Columnas de la agenda: en celular una tira que se desliza de costado; desde tablet, grilla.
const agendaStrip = 'no-scrollbar -mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-1 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0'
const agendaColumn = 'w-[80%] shrink-0 snap-start border border-bone/10 md:w-auto'

export function DayAgenda({ date, appointments, barbers, onOpen }: { date: string; appointments: AdminAppointment[]; barbers: { id: number; name: string }[]; onOpen?: (a: AdminAppointment) => void }) {
  const cols = barbers.length ? barbers : [{ id: 0, name: 'Sin barbero' }]
  const byBarber = (id: number) => appointments.filter((a) => (a.barber_id || 0) === id).sort((a, b) => a.start_time.localeCompare(b.start_time))
  return (
    <div className="space-y-3">
      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-bone/40">{formatDate(date)} · {appointments.length} cita(s)</p>
      <div className={agendaStrip + ' xl:grid-cols-3'}>
        {cols.map((b) => {
          const items = b.id === 0 ? appointments.filter((a) => !a.barber_id) : byBarber(b.id)
          if (barbers.length && items.length === 0) return null
          return (
            <div key={b.id} className={agendaColumn}>
              <div className="border-b border-bone/10 px-3 py-2 font-mono text-[9px] uppercase tracking-[0.14em] text-brass">{b.name}</div>
              <div className="max-h-[60vh] space-y-2 overflow-y-auto overscroll-contain p-3">
                {items.length === 0 ? <p className="text-xs text-bone/35">Sin citas</p> : items.map((a) => (
                  <button key={a.id} type="button" onClick={() => onOpen?.(a)} className="block w-full border border-bone/10 p-2 text-left transition-colors hover:border-brass/50">
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] text-bone/70">{a.start_time.slice(0,5)}–{a.end_time.slice(0,5)}</span>
                      <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-bone/40">{statusLabel[a.status] ?? a.status}</span>
                    </span>
                    <span className="block text-sm">{a.customer_name}</span>
                    <span className="block text-[11px] text-bone/45">{a.service?.name || '—'} · {formatMoney(a.price_cents)}</span>
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function WeekAgenda({ from, to, appointments, onOpen }: { from: string; to: string; appointments: AdminAppointment[]; onOpen?: (a: AdminAppointment) => void }) {
  const days: string[] = []
  const start = new Date(from + 'T00:00:00')
  for (let i = 0; i < 7; i++) { const d = new Date(start); d.setDate(start.getDate()+i); days.push(d.toLocaleDateString('en-CA')) }
  return (
    <div className="space-y-3">
      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-bone/40">{formatDate(from)} → {formatDate(to)} · {appointments.length} cita(s)</p>
      {/* En celular los días se deslizan de costado (cada uno con su scroll) en vez de apilarse. */}
      <div className={agendaStrip + ' xl:grid-cols-7'}>
        {days.map((day) => {
          const items = appointments.filter((a) => a.date === day).sort((a,b) => a.start_time.localeCompare(b.start_time))
          return (
            <div key={day} className={agendaColumn}>
              <div className="border-b border-bone/10 px-3 py-2">
                <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-brass">{formatLongDate(day)}</p>
                <p className="text-[10px] text-bone/40">{items.length} cita(s)</p>
              </div>
              {/* Un día cargado no estira la semana: cada día tiene su propio scroll. */}
              <div className="max-h-[50vh] space-y-2 overflow-y-auto overscroll-contain p-2">
                {items.length === 0 ? <p className="text-[11px] text-bone/30">—</p> : items.map((a) => (
                  <button key={a.id} type="button" onClick={() => onOpen?.(a)} className="block w-full border border-bone/10 p-2 text-left transition-colors hover:border-brass/50">
                    <span className="block font-mono text-[9px] text-bone/55">{a.start_time.slice(0,5)} {a.barber?.name ? `· ${a.barber.name}` : ''}</span>
                    <span className="block text-[11px]">{a.customer_name}</span>
                    <span className="block text-[10px] text-bone/40">{statusLabel[a.status] ?? a.status}</span>
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

const appointmentSections = [
  { key: 'list', label: 'Lista' },
  { key: 'agenda', label: 'Agenda' },
  { key: 'waitlist', label: 'Lista de espera' },
  { key: 'blocks', label: 'Bloqueos y cierres' },
] as const
type AppointmentSection = (typeof appointmentSections)[number]['key']
const appointmentSectionKeys = appointmentSections.map((t) => t.key)

const emptyFilters = { date: '', status: '', barber_id: '', q: '' }
const today = () => new Date().toLocaleDateString('en-CA')

export function AppointmentsTab({ focus }: { focus?: SearchFocus | null } = {}) {
  const { toast } = useToast()
  const [section, setSection] = useRememberedTab<AppointmentSection>('appointments', appointmentSectionKeys)
  const [options, setOptions] = useState<FilterOptions | null>(null)
  const [selected, setSelected] = useState<AdminAppointment | null>(null)

  // Lista: la búsqueda va al servidor cuando se deja de escribir; el resto de filtros, al cambiar.
  const [filters, setFilters] = useState(emptyFilters)
  const [search, setSearch] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [openCode, setOpenCode] = useState<string | null>(null)
  const [box, setBox] = useState<HTMLDivElement | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setFilters((f) => (f.q === search.trim() ? f : { ...f, q: search.trim() })), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const fetchPage = useCallback(
    (page: number) => api.admin.appointments({
      page,
      per_page: 20,
      date: filters.date || undefined,
      status: filters.status || undefined,
      barber_id: filters.barber_id ? Number(filters.barber_id) : undefined,
      q: filters.q || undefined,
    }),
    [filters],
  )
  const list = usePagedList(fetchPage, (cause) => toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar las citas.', 'error'))

  useEffect(() => {
    if (list.last && !options) setOptions(list.last.filters)
  }, [list.last, options])

  // Llegada desde el buscador global: lista filtrada por el código de la cita (o el texto
  // buscado), sin fecha ni estado para que no quede escondida; la cita puntual se abre.
  useEffect(() => {
    if (!focus) return
    const text = focus.code ?? focus.q ?? ''
    setSection('list')
    setSearch(text)
    setFilters({ ...emptyFilters, q: text })
    setOpenCode(focus.code ?? null)
    // Solo reacciona a un foco nuevo (setSection cambia de identidad en cada render).
  }, [focus])
  useEffect(() => {
    if (!openCode || list.loading) return
    const found = list.items.find((a) => a.code === openCode)
    if (found) setSelected(found)
    setOpenCode(null)
  }, [openCode, list.loading, list.items])

  // Agenda (día o semana).
  const [agendaMode, setAgendaMode] = useState<'day' | 'week'>('day')
  const [calDate, setCalDate] = useState(today)
  const [calBarber, setCalBarber] = useState('')
  const [calData, setCalData] = useState<AdminAppointment[]>([])
  const [calLoading, setCalLoading] = useState(false)

  const weekRange = useMemo(() => {
    const d = new Date(calDate + 'T00:00:00')
    const day = d.getDay()
    const diff = day === 0 ? -6 : 1 - day
    const monday = new Date(d); monday.setDate(d.getDate() + diff)
    const sunday = new Date(monday); sunday.setDate(monday.getDate() + 6)
    const fmt = (x: Date) => x.toLocaleDateString('en-CA')
    return { from: fmt(monday), to: fmt(sunday) }
  }, [calDate])
  const range = agendaMode === 'day' ? { from: calDate, to: calDate } : weekRange

  const loadCalendar = useCallback(async () => {
    setCalLoading(true)
    try {
      // Se piden todas las páginas: una semana cargada pasa de 100 citas y antes se cortaba.
      const all: AdminAppointment[] = []
      let page = 1
      let last = 1
      do {
        const data = await api.admin.appointments({ per_page: 100, page, date_from: range.from, date_to: range.to, barber_id: calBarber ? Number(calBarber) : undefined })
        all.push(...data.data)
        last = data.meta.last_page
        setOptions((o) => o ?? data.filters)
        page++
      } while (page <= last && page <= 10)
      setCalData(all)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar la agenda.', 'error')
    } finally {
      setCalLoading(false)
    }
  }, [range.from, range.to, calBarber, toast])

  useEffect(() => {
    if (section === 'agenda') void loadCalendar()
  }, [section, loadCalendar])

  const moveDate = (dir: -1 | 1) => {
    const d = new Date(calDate + 'T00:00:00')
    d.setDate(d.getDate() + dir * (agendaMode === 'week' ? 7 : 1))
    setCalDate(d.toLocaleDateString('en-CA'))
  }

  // Una cita editada se reemplaza en la lista y en la agenda sin volver a pedir todo.
  const applyUpdate = (updated: AdminAppointment) => {
    list.setItems((items) => items.map((a) => (a.id === updated.id ? updated : a)))
    setCalData((items) => items.map((a) => (a.id === updated.id ? updated : a)))
    setSelected((current) => (current?.id === updated.id ? updated : current))
  }

  const activeFilters = [filters.date, filters.status, filters.barber_id].filter(Boolean).length
  const barbers = (options?.barbers ?? []).map((b) => ({ id: b.id, name: b.name }))

  const exportCsv = () =>
    void api.admin.exportAppointments(
      section === 'agenda'
        ? { date_from: range.from, date_to: range.to, barber_id: calBarber ? Number(calBarber) : undefined }
        : { date_from: filters.date || undefined, date_to: filters.date || undefined, status: filters.status || undefined, barber_id: filters.barber_id ? Number(filters.barber_id) : undefined },
    ).catch((e) => toast(e instanceof ApiError ? e.firstError() : 'No pudimos exportar.', 'error'))

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Citas"
        description="Control global de turnos: filtrar, cambiar estado (incluido no asistió), agregar notas, reprogramar y exportar."
        action={
          (section === 'list' || section === 'agenda') && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={exportCsv} className="btn-outline-light">Exportar CSV</button>
              <button type="button" onClick={() => void (section === 'agenda' ? loadCalendar() : list.reload())} className="btn-outline-light">
                <ArrowPathIcon className={`h-3.5 w-3.5 ${(list.loading || calLoading) ? 'animate-spin' : ''}`} />
                Actualizar
              </button>
            </div>
          )
        }
      />

      <SubTabs
        label="Secciones de citas"
        value={section}
        onChange={setSection}
        tabs={appointmentSections.map((t) => ({ key: t.key, label: t.label, count: t.key === 'list' && !list.loading ? list.total : undefined }))}
      />

      {section === 'list' && (
        <>
          <div className="flex gap-2">
            <label className="relative block flex-1">
              <span className="sr-only">Buscar cita</span>
              <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-bone/35" />
              <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por código, nombre o teléfono" className="field-light pl-9" />
            </label>
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              aria-expanded={showFilters}
              className={`inline-flex shrink-0 items-center gap-2 border px-3 font-mono text-[9px] uppercase tracking-[0.12em] transition-colors ${showFilters || activeFilters ? 'border-brass/60 text-brass' : 'border-bone/20 text-bone/60 hover:border-bone/40'}`}
            >
              <AdjustmentsHorizontalIcon className="h-4 w-4" />
              <span className="hidden sm:inline">Filtros</span>
              {activeFilters > 0 && <span>{activeFilters}</span>}
            </button>
          </div>

          {showFilters && (
            <div className="grid gap-3 border border-bone/10 p-4 sm:grid-cols-3">
              <Field label="Fecha" type="date" value={filters.date} onChange={(date) => setFilters((f) => ({ ...f, date }))} />
              <Select
                label="Estado"
                value={filters.status}
                onChange={(status) => setFilters((f) => ({ ...f, status }))}
                options={[{ value: '', label: 'Todos' }, ...appointmentStatuses.map((s) => ({ value: s, label: statusLabel[s] ?? s }))]}
              />
              <Select
                label="Barbero"
                value={filters.barber_id}
                onChange={(barber_id) => setFilters((f) => ({ ...f, barber_id }))}
                options={[{ value: '', label: 'Todos' }, ...barbers.map((b) => ({ value: String(b.id), label: b.name }))]}
              />
              {activeFilters > 0 && (
                <button type="button" onClick={() => setFilters((f) => ({ ...emptyFilters, q: f.q }))} className="w-fit font-mono text-[9px] uppercase tracking-[0.12em] text-bone/45 hover:text-bone sm:col-span-3">
                  Quitar filtros
                </button>
              )}
            </div>
          )}

          {list.loading ? (
            <LoadingRows />
          ) : list.items.length === 0 ? (
            <EmptyState text="No hay citas con esos filtros." />
          ) : (
            <ScrollBox ref={setBox} label="Lista de citas">
              <ul className="divide-y divide-bone/10">
                {list.items.map((appt) => (
                  <AppointmentRow key={appt.id} appt={appt} onOpen={() => setSelected(appt)} onUpdated={applyUpdate} />
                ))}
              </ul>
              <LoadMore hasMore={list.hasMore} loading={list.loadingMore} onLoad={() => void list.loadMore()} root={box} total={list.total} shown={list.items.length} />
            </ScrollBox>
          )}
        </>
      )}

      {section === 'agenda' && (
        <>
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex h-[46px] border border-bone/20" role="group" aria-label="Vista de la agenda">
              {([['day', 'Día'], ['week', 'Semana']] as const).map(([k, l]) => (
                <button key={k} type="button" aria-pressed={agendaMode === k} onClick={() => setAgendaMode(k)} className={`px-3 py-2 font-mono text-[9px] uppercase tracking-[0.12em] ${agendaMode === k ? 'bg-bone text-ink' : 'text-bone/55 hover:text-bone'}`}>{l}</button>
              ))}
            </div>
            <div className="flex h-[46px] items-center border border-bone/20">
              <button type="button" aria-label={agendaMode === 'week' ? 'Semana anterior' : 'Día anterior'} onClick={() => moveDate(-1)} className="p-2 text-bone/60 hover:text-bone"><ChevronLeftIcon className="h-4 w-4" /></button>
              <button type="button" onClick={() => setCalDate(today())} className="px-2 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/60 hover:text-bone">Hoy</button>
              <button type="button" aria-label={agendaMode === 'week' ? 'Semana siguiente' : 'Día siguiente'} onClick={() => moveDate(1)} className="p-2 text-bone/60 hover:text-bone"><ChevronRightIcon className="h-4 w-4" /></button>
            </div>
            <div className="w-40"><Field label="Fecha" type="date" value={calDate} onChange={(v) => v && setCalDate(v)} /></div>
            {barbers.length > 0 && (
              <div className="w-48">
                <Select label="Barbero" value={calBarber} onChange={setCalBarber} options={[{ value: '', label: 'Todos' }, ...barbers.map((b) => ({ value: String(b.id), label: b.name }))]} />
              </div>
            )}
          </div>

          {calLoading ? <LoadingRows /> : agendaMode === 'day' ? (
            <DayAgenda date={calDate} appointments={calData} barbers={calBarber ? barbers.filter((b) => String(b.id) === calBarber) : barbers} onOpen={setSelected} />
          ) : (
            <WeekAgenda from={weekRange.from} to={weekRange.to} appointments={calData} onOpen={setSelected} />
          )}
        </>
      )}

      {section === 'waitlist' && <WaitlistPanel />}

      {section === 'blocks' && (
        <div className="space-y-5">
          <ClosuresPanel />
          <BarberBlocksPanel barbers={barbers} />
        </div>
      )}

      {selected && <AppointmentModal appt={selected} options={options} onClose={() => setSelected(null)} onUpdated={applyUpdate} />}
    </div>
  )
}

/** Cambia el estado de una cita; lo usan la fila (atajo) y la ventana. */
function useAppointmentUpdate(onUpdated: (a: AdminAppointment) => void) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const update = async (appt: AdminAppointment, payload: Parameters<typeof api.admin.updateAppointment>[1], fallback = 'No pudimos actualizar la cita.') => {
    setBusy(true)
    try {
      const res = await api.admin.updateAppointment(appt.id, payload)
      toast(res.message)
      onUpdated(res.appointment)
      return true
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : fallback, 'error')
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, update }
}

const isOpen = (a: AdminAppointment) => a.status === 'pending' || a.status === 'confirmed'

function AppointmentRow({ appt, onOpen, onUpdated }: { appt: AdminAppointment; onOpen: () => void; onUpdated: (a: AdminAppointment) => void }) {
  const { busy, update } = useAppointmentUpdate(onUpdated)
  const unpaid = appt.status === 'completed' && !appt.paid_at

  return (
    <li className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-bone/[0.03]">
      <button type="button" onClick={onOpen} className="grid min-w-0 flex-1 gap-x-4 gap-y-0.5 text-left sm:grid-cols-[110px_minmax(0,1.3fr)_minmax(0,1fr)_auto] sm:items-center">
        <span className="font-mono text-[10px] text-bone/60">
          {formatDate(appt.date)} <span className="text-bone/90">{appt.start_time.slice(0, 5)}</span>
        </span>
        <span className="min-w-0">
          <span className="flex items-center truncate font-medium">{appt.customer_name}<NoShowBadge count={appt.customer_no_shows} /></span>
          <span className="block truncate font-mono text-[9px] uppercase tracking-[0.12em] text-bone/35">{appt.code} · {formatPhone(appt.customer_phone) || '—'}</span>
        </span>
        <span className="truncate text-xs text-bone/50">
          {appt.service?.name || '—'} · {appt.barber?.name || '—'} · <span className="font-mono text-bone/75">{formatMoney(appt.price_cents)}</span>
        </span>
        <span className="flex flex-wrap gap-1">
          <span className="w-fit border border-bone/20 px-2 py-0.5 font-mono text-[8px] uppercase tracking-[0.12em] text-bone/55">{statusLabel[appt.status] ?? appt.status}</span>
          {unpaid && <span className="w-fit border border-amber-300/30 px-2 py-0.5 font-mono text-[8px] uppercase tracking-[0.12em] text-amber-200/80">Sin cobrar</span>}
        </span>
      </button>
      {isOpen(appt) ? (
        <button type="button" disabled={busy} onClick={() => void update(appt, { status: 'completed' })} className="btn-outline-light shrink-0 px-3 py-2 text-[9px] disabled:opacity-40">
          Completada
        </button>
      ) : (
        <ChevronRightIcon className="h-4 w-4 shrink-0 text-bone/25" aria-hidden />
      )}
    </li>
  )
}

function AppointmentModal({ appt, options, onClose, onUpdated }: { appt: AdminAppointment; options: FilterOptions | null; onClose: () => void; onUpdated: (a: AdminAppointment) => void }) {
  const { toast } = useToast()
  const { busy, update } = useAppointmentUpdate(onUpdated)
  const [draft, setDraft] = useState({ status: appt.status, notes: appt.notes ?? '' })
  useEffect(() => setDraft({ status: appt.status, notes: appt.notes ?? '' }), [appt])
  const dirty = draft.status !== appt.status || draft.notes !== (appt.notes ?? '')

  const [moving, setMoving] = useState(false)
  const [move, setMove] = useState({ service_id: String(appt.service_id), barber_id: String(appt.barber_id), date: appt.date, start_time: appt.start_time.slice(0, 5) })
  const [slots, setSlots] = useState<string[]>([])
  const [loadingSlots, setLoadingSlots] = useState(false)

  const loadSlots = async () => {
    const barber = options?.barbers.find((b) => b.id === Number(move.barber_id))
    if (!barber) return toast('Seleccioná un barbero.', 'error')
    setLoadingSlots(true)
    setSlots([])
    try {
      const data = await api.availability(barber.slug, Number(move.service_id), move.date)
      const next = data.slots || []
      setSlots(next)
      setMove((m) => ({ ...m, start_time: next.includes(m.start_time) ? m.start_time : (next[0] ?? '') }))
      if (next.length === 0) toast('No hay horarios disponibles para esa fecha.', 'info')
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar horarios.', 'error')
    } finally {
      setLoadingSlots(false)
    }
  }

  const saveMove = async () => {
    if (!move.service_id || !move.barber_id || !move.date || !move.start_time) return toast('Completá servicio, barbero, fecha y horario.', 'error')
    const ok = await update(appt, { service_id: Number(move.service_id), barber_id: Number(move.barber_id), date: move.date, start_time: move.start_time, status: draft.status, notes: draft.notes }, 'No pudimos reprogramar la cita.')
    if (ok) setMoving(false)
  }

  const quick = (status: AppointmentStatus) => void update(appt, { status })

  const footer = (
    <div className="flex flex-wrap items-center gap-2">
      {appt.status !== 'completed' && appt.status !== 'cancelled' && (
        <>
          <button type="button" disabled={busy} onClick={() => quick('completed')} className="btn-brass text-[9px] disabled:opacity-40">Marcar completada</button>
          {(appt.status !== 'no_show' || appt.auto_closed) && (
            <button type="button" disabled={busy} onClick={() => quick('no_show')} className="btn-outline-light text-[9px] disabled:opacity-40">{appt.status === 'no_show' ? 'Confirmar falta' : 'No asistió'}</button>
          )}
          <button type="button" disabled={busy} onClick={() => quick('cancelled')} className="btn-outline-light text-[9px] disabled:opacity-40">Cancelar</button>
        </>
      )}
      {(appt.status === 'no_show' || appt.status === 'cancelled') && (
        <button type="button" disabled={busy} onClick={() => quick('confirmed')} className="btn-outline-light text-[9px] disabled:opacity-40">Reabrir como confirmada</button>
      )}
      <button type="button" disabled={busy} onClick={() => setMoving((v) => !v)} aria-expanded={moving} className="btn-outline-light text-[9px] disabled:opacity-40">
        {moving ? 'Cerrar reprogramación' : 'Reprogramar'}
      </button>
    </div>
  )

  return (
    <Modal title={appt.customer_name} subtitle={`${appt.code} · ${statusLabel[appt.status] ?? appt.status}`} onClose={onClose} footer={footer}>
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        <div><dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/35">Cuándo</dt><dd className="mt-0.5">{formatDate(appt.date)} · {appt.start_time.slice(0, 5)}–{appt.end_time.slice(0, 5)}</dd></div>
        <div><dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/35">Servicio y barbero</dt><dd className="mt-0.5">{appt.service?.name || '—'} · {appt.barber?.name || '—'}</dd></div>
        <div><dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/35">Contacto</dt><dd className="mt-0.5 break-all">{formatPhone(appt.customer_phone) || '—'}{appt.customer_email ? ` · ${appt.customer_email}` : ''}</dd></div>
        <div><dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/35">Cuenta</dt><dd className="mt-0.5">{appt.user ? appt.user.name : 'Sin cuenta'}<NoShowBadge count={appt.customer_no_shows} /></dd></div>
        <div><dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/35">Precio y puntos</dt><dd className="mt-0.5">{formatMoney(appt.price_cents)} · esperados {appt.points_expected} · acreditados {appt.points_awarded}</dd></div>
        {appt.status === 'completed' && (
          <div>
            <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/35">Cobro</dt>
            <dd className={`mt-0.5 ${appt.paid_at ? 'text-emerald-300/80' : 'text-amber-200/80'}`}>
              {appt.paid_at
                ? `${paymentLabels[appt.payment_method ?? ''] ?? '—'} ${formatMoney(appt.paid_cents ?? 0)}${appt.tip_cents ? ` + propina ${formatMoney(appt.tip_cents)}` : ''}`
                : 'Sin cobrar · registralo en Caja'}
            </dd>
          </div>
        )}
      </dl>

      {appt.status === 'no_show' && appt.auto_closed && (
        <p className="mt-4 border border-amber-300/30 p-3 text-xs leading-relaxed text-amber-100/80">
          Cerrada sola, no cuenta como falta. Quedó pendiente y el sistema la cerró al terminar el día: si el cliente vino, marcala como completada (se acreditan los puntos); si de verdad no vino, confirmá la falta.
        </p>
      )}

      {moving && (
        <div className="mt-5 border border-bone/10 bg-black/10 p-4">
          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-brass">Reprogramar cita</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Select label="Servicio" value={move.service_id} onChange={(service_id) => { setMove((m) => ({ ...m, service_id, start_time: '' })); setSlots([]) }} options={(options?.services ?? []).map((s) => ({ value: String(s.id), label: s.name }))} />
            <Select label="Barbero" value={move.barber_id} onChange={(barber_id) => { setMove((m) => ({ ...m, barber_id, start_time: '' })); setSlots([]) }} options={(options?.barbers ?? []).map((b) => ({ value: String(b.id), label: b.name }))} />
            <Field label="Fecha" type="date" value={move.date} onChange={(date) => { setMove((m) => ({ ...m, date, start_time: '' })); setSlots([]) }} />
            <div className="flex items-end">
              <button type="button" disabled={loadingSlots || busy} onClick={() => void loadSlots()} className="btn-outline-light w-full disabled:opacity-40">{loadingSlots ? 'Cargando…' : 'Ver horarios'}</button>
            </div>
          </div>
          {slots.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {slots.map((slot) => (
                <button key={slot} type="button" onClick={() => setMove((m) => ({ ...m, start_time: slot }))} className={`border px-3 py-1.5 font-mono text-[10px] ${move.start_time === slot ? 'border-brass bg-brass text-ink' : 'border-bone/20 text-bone/60 hover:border-bone/40'}`}>
                  {slot}
                </button>
              ))}
            </div>
          )}
          <button type="button" disabled={busy || !move.start_time || slots.length === 0} onClick={() => void saveMove()} className="btn-brass mt-4 disabled:opacity-40">
            {busy ? 'Guardando…' : 'Guardar reprogramación'}
          </button>
        </div>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-[180px_1fr]">
        <Select label="Estado" value={draft.status} onChange={(status) => setDraft((d) => ({ ...d, status: status as AppointmentStatus }))} options={appointmentStatuses.map((s) => ({ value: s, label: statusLabel[s] ?? s }))} />
        <TextArea label="Notas internas" value={draft.notes} onChange={(notes) => setDraft((d) => ({ ...d, notes }))} rows={2} />
      </div>
      <button type="button" disabled={busy || !dirty} onClick={() => void update(appt, { status: draft.status, notes: draft.notes })} className="btn-brass mt-3 disabled:opacity-40">
        {busy ? 'Guardando…' : 'Guardar estado y notas'}
      </button>
    </Modal>
  )
}

/* ------------------------------------------------------------------ */
/* Clientes                                                            */
/* ------------------------------------------------------------------ */
