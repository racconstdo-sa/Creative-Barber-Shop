// Admin · RewardsTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { PencilSquareIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import type { AdminReward } from '../../types'
import { RedemptionsPanel } from './RedemptionsPanel'
import { EmptyState, Field, FormActions, LoadingRows, SectionHeader, Tag, TextArea, Toggle } from './ui'

export type RewardDraft = {
  name: string
  description: string
  points_cost: string
  stock: string
  is_active: boolean
  sort: string
}

export const emptyReward: RewardDraft = {
  name: '',
  description: '',
  points_cost: '600',
  stock: '',
  is_active: true,
  sort: '0',
}

export function RewardsTab() {
  const { toast } = useToast()
  const [items, setItems] = useState<AdminReward[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<AdminReward | 'new' | null>(null)
  const [busy, setBusy] = useState<number | null>(null)
  // Arranca en los activos: los archivados quedan a un clic, sin mezclarse con lo que ven los clientes.
  const [filter, setFilter] = useState<'active' | 'archived'>('active')
  const counts = { active: items.filter((r) => r.is_active).length, archived: items.filter((r) => !r.is_active).length }
  const visible = items.filter((r) => (filter === 'active') === r.is_active)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await api.admin.rewards()
      setItems(result.data)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar los premios.', 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    void load()
  }, [load])

  const archive = async (item: AdminReward) => {
    setBusy(item.id)
    try {
      const result = await api.admin.archiveReward(item.id)
      toast(result.message, 'info')
      await load()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos archivar el premio.', 'error')
    } finally {
      setBusy(null)
    }
  }

  const toggle = async (item: AdminReward) => {
    setBusy(item.id)
    try {
      await api.admin.updateReward(item.id, { ...item, is_active: !item.is_active })
      await load()
      toast('Premio publicado de nuevo.', 'info')
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos actualizar el premio.', 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Premios"
        description="Los premios que los clientes canjean con sus puntos. Archivar un premio lo oculta sin borrar canjes anteriores."
        action={
          <button type="button" onClick={() => setEditing('new')} className="btn-brass">
            <PlusIcon className="h-3.5 w-3.5" />
            Nuevo premio
          </button>
        }
      />

      {editing && (
        <RewardForm
          key={editing === 'new' ? 'new' : editing.id}
          initial={editing === 'new' ? null : editing}
          onCancel={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null)
            await load()
          }}
        />
      )}

      {!loading && items.length > 0 && (
        <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1" role="group" aria-label="Filtrar premios">
          {([['active', 'Activos'], ['archived', 'Archivados']] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={`shrink-0 border px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] transition-colors ${filter === key ? 'border-brass bg-brass/10 text-brass' : 'border-bone/15 text-bone/50 hover:border-bone/40 hover:text-bone'}`}
            >
              {label} <span className="opacity-60">{counts[key]}</span>
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <LoadingRows />
      ) : items.length === 0 ? (
        <EmptyState text="Todavía no hay premios configurados." />
      ) : visible.length === 0 ? (
        <EmptyState text={filter === 'active' ? 'No hay premios activos: los clientes no tienen nada para canjear.' : 'No hay premios archivados.'} />
      ) : (
        <div className="divide-y divide-bone/10 border-y border-bone/10">
          {visible.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className={`text-sm font-medium ${item.is_active ? '' : 'text-bone/40 line-through'}`}>
                    {item.name}
                  </p>
                  {!item.is_active && <Tag>archivado</Tag>}
                </div>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-bone/35">
                  {item.points_cost} pts · {item.stock === null ? 'stock ilimitado' : `stock ${item.stock}`} · orden {item.sort}
                </p>
                {item.description && <p className="mt-1 text-xs text-bone/45">{item.description}</p>}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Archivar y ocultar eran lo mismo (dos botones para una acción): queda
                    Archivar mientras está publicado y Publicar para volver a mostrarlo. */}
                {!item.is_active && (
                  <button
                    type="button"
                    onClick={() => void toggle(item)}
                    disabled={busy === item.id}
                    className="border border-bone/20 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/60 transition-colors hover:border-bone hover:text-bone disabled:opacity-40"
                  >
                    Publicar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditing(item)}
                  className="inline-flex items-center gap-1.5 border border-bone/20 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/60 transition-colors hover:border-bone hover:text-bone"
                >
                  <PencilSquareIcon className="h-3.5 w-3.5" />
                  Editar
                </button>
                {item.is_active && (
                  <button
                    type="button"
                    onClick={() => void archive(item)}
                    disabled={busy === item.id}
                    className="inline-flex items-center gap-1.5 border border-red-500/30 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-red-200/70 transition-colors hover:border-red-400 hover:text-red-200 disabled:opacity-40"
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                    Archivar
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <RedemptionsPanel />
    </div>
  )
}

export function RewardForm({
  initial,
  onCancel,
  onSaved,
}: {
  initial: AdminReward | null
  onCancel: () => void
  onSaved: () => Promise<void>
}) {
  const { toast } = useToast()
  const [draft, setDraft] = useState<RewardDraft>(
    initial
      ? {
          name: initial.name,
          description: initial.description ?? '',
          points_cost: String(initial.points_cost),
          stock: initial.stock === null ? '' : String(initial.stock),
          is_active: initial.is_active,
          sort: String(initial.sort),
        }
      : emptyReward,
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const set = (patch: Partial<RewardDraft>) => setDraft((current) => ({ ...current, ...patch }))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError(null)

    const payload = {
      name: draft.name,
      description: draft.description,
      points_cost: Number(draft.points_cost) || 0,
      stock: draft.stock === '' ? null : Number(draft.stock),
      is_active: draft.is_active,
      sort: Number(draft.sort) || 0,
    }

    try {
      const result = initial
        ? await api.admin.updateReward(initial.id, payload)
        : await api.admin.createReward(payload)
      toast(result.message)
      await onSaved()
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar el premio.'
      setError(message)
      toast(message, 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="border border-brass/30 bg-brass/[0.04] p-5">
      <p className="eyebrow text-brass">{initial ? 'Editar premio' : 'Nuevo premio'}</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Nombre" value={draft.name} onChange={(value) => set({ name: value })} required />
        <Field
          label="Puntos"
          type="number"
          value={draft.points_cost}
          onChange={(value) => set({ points_cost: value })}
          min={1}
          required
        />
        <div className="sm:col-span-2">
          <TextArea label="Descripción" value={draft.description} onChange={(value) => set({ description: value })} />
        </div>
        <Field
          label="Stock (vacío = ilimitado)"
          type="number"
          value={draft.stock}
          onChange={(value) => set({ stock: value })}
          min={0}
          hint="Dejá vacío si el premio siempre está disponible."
        />
        <Field label="Orden" type="number" value={draft.sort} onChange={(value) => set({ sort: value })} min={0} />
        <div className="sm:col-span-2">
          <Toggle
            checked={draft.is_active}
            onChange={(value) => set({ is_active: value })}
            label="Premio visible para los clientes"
          />
        </div>
      </div>
      <FormActions error={error} saving={saving} onCancel={onCancel} />
    </form>
  )
}

/* ------------------------------------------------------------------ */
/* Pedidos                                                             */
/* ------------------------------------------------------------------ */
