// Admin · TeamTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { PencilSquareIcon, PlusIcon, TrashIcon, UserGroupIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import type { AdminBarber, AdminBarberBlock } from '../../types'
import { Card, EmptyState, Field, FormActions, ImageField, LoadingRows, SectionHeader, Tag, TextArea, Toggle, dayLabels } from './ui'
import { formatDate } from '../../lib/format'

export type BarberDraft = {
  name: string
  title: string
  bio: string
  photo_url: string
  instagram: string
  work_days: number[]
  start_time: string
  end_time: string
  is_active: boolean
  sort: string
  commission_percent: string
  /** Horario distinto por día (null = mismo horario todos los días). */
  schedule: BarberSchedule | null
}

export const emptyBarber: BarberDraft = {
  name: '',
  title: 'Barbero',
  bio: '',
  photo_url: '',
  instagram: '',
  work_days: [1, 2, 3, 4, 5, 6],
  start_time: '10:00',
  end_time: '19:00',
  is_active: true,
  sort: '0',
  commission_percent: '0',
  schedule: null,
}

export function TeamTab() {
  const { toast } = useToast()
  const [items, setItems] = useState<AdminBarber[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<AdminBarber | 'new' | null>(null)
  const [busy, setBusy] = useState<number | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await api.admin.barbers()
      setItems(result.data)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar el equipo.', 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    void load()
  }, [load])

  const archive = async (item: AdminBarber) => {
    setBusy(item.id)
    try {
      const result = await api.admin.deleteBarber(item.id)
      toast(result.message, 'info')
      await load()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos archivar al barbero.', 'error')
    } finally {
      setBusy(null)
    }
  }

  const toggle = async (item: AdminBarber) => {
    setBusy(item.id)
    try {
      await api.admin.updateBarber(item.id, { ...item, is_active: !item.is_active })
      await load()
      toast(item.is_active ? 'Barbero oculto del sitio.' : 'Barbero publicado de nuevo.', 'info')
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos actualizar al barbero.', 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Equipo"
        description="Los barberos que aparecen en /equipo y en la reserva. Los horarios definen qué turnos se pueden agendar."
        action={
          <button type="button" onClick={() => setEditing('new')} className="btn-brass">
            <PlusIcon className="h-3.5 w-3.5" />
            Nuevo barbero
          </button>
        }
      />

      {editing && (
        <BarberForm
          key={editing === 'new' ? 'new' : editing.id}
          initial={editing === 'new' ? null : editing}
          onCancel={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null)
            await load()
          }}
        />
      )}

      {loading ? (
        <LoadingRows />
      ) : items.length === 0 ? (
        <EmptyState text="Todavía no hay barberos cargados." />
      ) : (
        <div className="divide-y divide-bone/10 border-y border-bone/10">
          {items.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
              <div className="flex min-w-0 items-center gap-4">
                {item.photo_url ? (
                  <img
                    src={item.photo_url}
                    alt={item.name}
                    className="h-14 w-14 shrink-0 object-cover grayscale"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center border border-bone/15 text-bone/30">
                    <UserGroupIcon className="h-5 w-5" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className={`text-sm font-medium ${item.is_active ? '' : 'text-bone/40 line-through'}`}>
                      {item.name}
                    </p>
                    {!item.is_active && <Tag>archivado</Tag>}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-bone/45">{item.title}</p>
                  <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/30">
                    {item.work_days.map((day) => dayLabels[day]).join(' · ')} · {item.start_time}–{item.end_time}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void toggle(item)}
                  disabled={busy === item.id}
                  className="border border-bone/20 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/60 transition-colors hover:border-bone hover:text-bone disabled:opacity-40"
                >
                  {item.is_active ? 'Ocultar' : 'Publicar'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(item)}
                  className="inline-flex items-center gap-1.5 border border-bone/20 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/60 transition-colors hover:border-bone hover:text-bone"
                >
                  <PencilSquareIcon className="h-3.5 w-3.5" />
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => void archive(item)}
                  disabled={busy === item.id}
                  className="inline-flex items-center gap-1.5 border border-red-500/30 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-red-200/70 transition-colors hover:border-red-400 hover:text-red-200 disabled:opacity-40"
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                  Archivar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <BarberBlocksPanel barbers={items} />
    </div>
  )
}

export function BarberBlocksPanel({ barbers }: { barbers: Array<Pick<AdminBarber, "id" | "name">> }) {
  const { toast } = useToast()
  const [items, setItems] = useState<AdminBarberBlock[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [busy, setBusy] = useState<number | null>(null)
  const [draft, setDraft] = useState({ barber_id: '', date: new Date().toISOString().slice(0, 10), full_day: true, start_time: '10:00', end_time: '12:00', reason: '' })

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.admin.barberBlocks({ date_from: new Date().toISOString().slice(0, 10) })
      setItems(res.data)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar los bloqueos.', 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => { void load() }, [load])

  useEffect(() => {
    if (!draft.barber_id && barbers[0]) setDraft((d) => ({ ...d, barber_id: String(barbers[0].id) }))
  }, [barbers, draft.barber_id])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!draft.barber_id) return
    setSaving(true)
    try {
      const res = await api.admin.createBarberBlock({
        barber_id: Number(draft.barber_id),
        date: draft.date,
        start_time: draft.full_day ? null : draft.start_time,
        end_time: draft.full_day ? null : draft.end_time,
        reason: draft.reason || null,
      })
      toast(res.message)
      setDraft((d) => ({ ...d, reason: '' }))
      await load()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos crear el bloqueo.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (id: number) => {
    setBusy(id)
    try {
      const res = await api.admin.deleteBarberBlock(id)
      toast(res.message, 'info')
      await load()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos eliminar el bloqueo.', 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card title="Bloqueos y ausencias" description="Bloqueá un día completo o un rango horario para que no aparezca disponible en la reserva.">
      <form onSubmit={submit} className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <label className="block lg:col-span-1">
          <span className="mb-1 block font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40">Barbero</span>
          <select value={draft.barber_id} onChange={(e) => setDraft((d) => ({ ...d, barber_id: e.target.value }))} className="field-light">
            <option value="">Elegí…</option>
            {barbers.map((b) => <option key={b.id} value={String(b.id)}>{b.name}</option>)}
          </select>
        </label>
        <Field label="Fecha" type="date" value={draft.date} onChange={(v) => setDraft((d) => ({ ...d, date: v }))} required />
        <div className="flex items-end pb-2"><Toggle label="Día completo" checked={draft.full_day} onChange={(v) => setDraft((d) => ({ ...d, full_day: v }))} /></div>
        {!draft.full_day ? (
          <>
            <Field label="Desde" type="time" value={draft.start_time} onChange={(v) => setDraft((d) => ({ ...d, start_time: v }))} required />
            <Field label="Hasta" type="time" value={draft.end_time} onChange={(v) => setDraft((d) => ({ ...d, end_time: v }))} required />
          </>
        ) : <div className="hidden lg:block lg:col-span-2" />}
        <div className={draft.full_day ? 'lg:col-span-2' : 'lg:col-span-1'}>
          <Field label="Motivo" value={draft.reason} onChange={(v) => setDraft((d) => ({ ...d, reason: v }))} placeholder="Vacaciones, médico…" />
        </div>
        <div className="sm:col-span-2 lg:col-span-6 flex justify-end">
          <button type="submit" disabled={saving || !draft.barber_id} className="btn-brass disabled:opacity-40">
            {saving ? 'Guardando…' : 'Agregar bloqueo'}
          </button>
        </div>
      </form>

      {loading ? <LoadingRows /> : items.length === 0 ? <EmptyState text="No hay bloqueos próximos." /> : (
        <div className="divide-y divide-bone/10 border-y border-bone/10">
          {items.map((b) => (
            <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <div>
                <p className="font-medium">{b.barber_name || `Barbero #${b.barber_id}`}</p>
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-bone/40">
                  {formatDate(b.date)} · {b.start_time && b.end_time ? `${b.start_time}–${b.end_time}` : 'Día completo'}
                  {b.reason ? ` · ${b.reason}` : ''}
                </p>
              </div>
              <button type="button" onClick={() => void remove(b.id)} disabled={busy === b.id} className="border border-red-500/30 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-red-200/70 hover:border-red-400 hover:text-red-200 disabled:opacity-40">
                Eliminar
              </button>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

export function BarberForm({
  initial,
  onCancel,
  onSaved,
}: {
  initial: AdminBarber | null
  onCancel: () => void
  onSaved: () => Promise<void>
}) {
  const { toast } = useToast()
  const [draft, setDraft] = useState<BarberDraft>(
    initial
      ? {
          name: initial.name,
          title: initial.title,
          bio: initial.bio ?? '',
          photo_url: initial.photo_url ?? '',
          instagram: initial.instagram ?? '',
          work_days: initial.work_days ?? [1, 2, 3, 4, 5, 6],
          start_time: initial.start_time,
          end_time: initial.end_time,
          is_active: initial.is_active,
          sort: String(initial.sort),
          commission_percent: String(initial.commission_percent ?? 0),
          schedule: initial.schedule ?? null,
        }
      : emptyBarber,
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const set = (patch: Partial<BarberDraft>) => setDraft((current) => ({ ...current, ...patch }))

  const toggleDay = (day: number) =>
    set({
      work_days: draft.work_days.includes(day)
        ? draft.work_days.filter((item) => item !== day)
        : [...draft.work_days, day].sort(),
    })

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError(null)

    if (draft.schedule && !Object.values(draft.schedule).some(Boolean)) {
      setSaving(false)
      setError('Elegí al menos un día de trabajo.')
      return
    }

    if (!draft.schedule && draft.work_days.length === 0) {
      setSaving(false)
      setError('Elegí al menos un día de trabajo.')
      return
    }

    const payload = {
      name: draft.name,
      title: draft.title,
      bio: draft.bio,
      photo_url: draft.photo_url,
      instagram: draft.instagram,
      work_days: draft.work_days,
      start_time: draft.start_time,
      end_time: draft.end_time,
      is_active: draft.is_active,
      sort: Number(draft.sort) || 0,
      commission_percent: Math.min(100, Math.max(0, Math.round(Number(draft.commission_percent) || 0))),
      schedule: draft.schedule,
    }

    try {
      const result = initial
        ? await api.admin.updateBarber(initial.id, payload)
        : await api.admin.createBarber(payload)
      toast(result.message)
      await onSaved()
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar al barbero.'
      setError(message)
      toast(message, 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="border border-brass/40 bg-white/[0.04] p-5 sm:p-6">
      <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-brass">
        {initial ? `Editando · ${initial.name}` : 'Nuevo barbero'}
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Nombre" value={draft.name} onChange={(value) => set({ name: value })} required />
        <Field label="Especialidad / cargo" value={draft.title} onChange={(value) => set({ title: value })} required />
        <Field label="Instagram" value={draft.instagram} onChange={(value) => set({ instagram: value })} placeholder="@usuario" />
        <Field
          label="Orden"
          type="number"
          value={draft.sort}
          onChange={(value) => set({ sort: value })}
          min={0}
        />
        <Field
          label="Comisión (%)"
          type="number"
          value={draft.commission_percent}
          onChange={(value) => set({ commission_percent: value })}
          min={0}
          max={100}
          hint="Parte del servicio cobrado que le corresponde. Las propinas son completas para el barbero."
        />
      </div>

      <div className="mt-4">
        <TextArea label="Biografía" value={draft.bio} onChange={(value) => set({ bio: value })} rows={3} />
      </div>

      <div className="mt-4">
        <ImageField
          label="Foto del barbero"
          value={draft.photo_url}
          onChange={(value) => set({ photo_url: value })}
        />
      </div>

      <label className="mt-5 flex items-center gap-2 text-xs text-bone/70">
        <input
          type="checkbox"
          checked={draft.schedule !== null}
          onChange={(e) => set({ schedule: e.target.checked ? scheduleFromSimple(draft.work_days, draft.start_time, draft.end_time) : null })}
        />
        Horario distinto por día y descansos fijos (almuerzo)
      </label>

      {draft.schedule && <ScheduleEditor schedule={draft.schedule} onChange={(schedule) => set({ schedule })} />}

      <div className={`mt-5 grid gap-5 sm:grid-cols-2 ${draft.schedule ? 'hidden' : ''}`}>
        <div>
          <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Días de trabajo</p>
          <div className="flex flex-wrap gap-1.5">
            {dayLabels.map((label, day) => (
              <button
                key={label}
                type="button"
                onClick={() => toggleDay(day)}
                className={`h-9 w-11 border font-mono text-[9px] uppercase tracking-[0.1em] transition-colors ${
                  draft.work_days.includes(day)
                    ? 'border-brass bg-brass text-ink'
                    : 'border-bone/20 text-bone/50 hover:border-bone/50 hover:text-bone'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Abre"
            type="time"
            value={draft.start_time}
            onChange={(value) => set({ start_time: value })}
            required={!draft.schedule}
          />
          <Field
            label="Cierra"
            type="time"
            value={draft.end_time}
            onChange={(value) => set({ end_time: value })}
            required={!draft.schedule}
          />
        </div>
      </div>

      <div className="mt-5">
        <Toggle label="Visible en el sitio" checked={draft.is_active} onChange={(value) => set({ is_active: value })} />
      </div>

      <FormActions error={error} saving={saving} onCancel={onCancel} />
    </form>
  )
}

/* ------------------------------------------------------------------ */
/* Galería                                                             */
/* ------------------------------------------------------------------ */

export type BarberSchedule = Record<string, { start: string; end: string; breaks?: { start: string; end: string }[] } | null>

function scheduleFromSimple(days: number[], start: string, end: string): BarberSchedule {
  const out: BarberSchedule = {}
  for (let d = 0; d <= 6; d++) out[String(d)] = days.includes(d) ? { start, end, breaks: [] } : null
  return out
}

/** Una fila por día: trabaja sí/no, entrada, salida y un descanso opcional. */
function ScheduleEditor({ schedule, onChange }: { schedule: BarberSchedule; onChange: (s: BarberSchedule) => void }) {
  const setDay = (d: number, value: BarberSchedule[string]) => onChange({ ...schedule, [String(d)]: value })
  // Lunes primero, domingo al final.
  const order = [1, 2, 3, 4, 5, 6, 0]

  return (
    <div className="mt-3 space-y-2 border border-bone/10 p-3">
      {order.map((d) => {
        const day = schedule[String(d)] ?? null
        const brk = day?.breaks?.[0]
        return (
          <div key={d} className="grid items-center gap-2 sm:grid-cols-[70px_1fr_1fr_1fr_1fr]">
            <label className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-bone/60">
              <input type="checkbox" checked={!!day} onChange={(e) => setDay(d, e.target.checked ? { start: '10:00', end: '19:00', breaks: [] } : null)} />
              {dayLabels[d]}
            </label>
            {day ? (
              <>
                <input type="time" aria-label={`Entrada ${dayLabels[d]}`} value={day.start} onChange={(e) => setDay(d, { ...day, start: e.target.value })} className="field-light py-1.5 text-xs" />
                <input type="time" aria-label={`Salida ${dayLabels[d]}`} value={day.end} onChange={(e) => setDay(d, { ...day, end: e.target.value })} className="field-light py-1.5 text-xs" />
                <input
                  type="time"
                  aria-label={`Descanso desde ${dayLabels[d]}`}
                  title="Descanso desde (opcional)"
                  value={brk?.start ?? ''}
                  onChange={(e) => setDay(d, { ...day, breaks: e.target.value ? [{ start: e.target.value, end: brk?.end || e.target.value }] : [] })}
                  className="field-light py-1.5 text-xs"
                />
                <input
                  type="time"
                  aria-label={`Descanso hasta ${dayLabels[d]}`}
                  title="Descanso hasta (opcional)"
                  value={brk?.end ?? ''}
                  disabled={!brk}
                  onChange={(e) => setDay(d, { ...day, breaks: brk ? [{ start: brk.start, end: e.target.value }] : [] })}
                  className="field-light py-1.5 text-xs disabled:opacity-30"
                />
              </>
            ) : (
              <span className="text-[11px] text-bone/30 sm:col-span-4">No trabaja</span>
            )}
          </div>
        )
      })}
      <p className="pt-1 text-[10px] text-bone/35">Columnas: entrada · salida · descanso desde · descanso hasta (dejá el descanso vacío si no tiene).</p>
    </div>
  )
}
