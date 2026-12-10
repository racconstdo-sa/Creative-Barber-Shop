// Admin · ServicesTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { CheckIcon, PencilSquareIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import { formatMoney } from '../../lib/format'
import type { AdminService, AdminServiceCategory } from '../../types'
import { Card, EmptyState, Field, FormActions, LoadingRows, Modal, ScrollBox, SectionHeader, Select, SubTabs, Tag, TextArea, Toggle, useRememberedTab } from './ui'
import type { SearchFocus } from './AdminSearch'

export type ServiceDraft = {
  name: string
  description: string
  duration_min: string
  price: string
  /** id de la categoría como texto ('' = sin categoría). */
  category_id: string
  is_featured: boolean
  is_active: boolean
  sort: string
}

export const emptyService: ServiceDraft = {
  name: '',
  description: '',
  duration_min: '45',
  price: '',
  category_id: '',
  is_featured: false,
  is_active: true,
  sort: '0',
}

const serviceSections = [
  { key: 'services', label: 'Servicios' },
  { key: 'categories', label: 'Categorías' },
] as const
type ServiceSection = (typeof serviceSections)[number]['key']
const serviceSectionKeys = serviceSections.map((t) => t.key)

export function ServicesTab({ focus }: { focus?: SearchFocus | null } = {}) {
  const { toast } = useToast()
  const [section, setSection] = useRememberedTab<ServiceSection>('services', serviceSectionKeys)
  const [items, setItems] = useState<AdminService[]>([])
  const [categories, setCategories] = useState<AdminServiceCategory[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<AdminService | 'new' | null>(null)
  const [busy, setBusy] = useState<number | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [result, cats] = await Promise.all([api.admin.services(), api.admin.serviceCategories()])
      setItems(result.data)
      setCategories(cats.data)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar los servicios.', 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    void load()
  }, [load])

  // Llegada desde el buscador global: abre el formulario de ese servicio.
  useEffect(() => {
    if (!focus?.id || loading) return
    const item = items.find((service) => service.id === focus.id)
    if (item) {
      setSection('services')
      setEditing(item)
    }
    // Solo cuando llega un foco nuevo o terminan de cargar los servicios.
  }, [focus, loading])

  const archive = async (item: AdminService) => {
    if (!window.confirm(`¿Eliminar "${item.name}"? Si tiene citas registradas no se borra: queda oculto, para no perder el historial.`)) return
    setBusy(item.id)
    try {
      const result = await api.admin.deleteService(item.id)
      toast(result.message, 'info')
      await load()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos eliminar el servicio.', 'error')
    } finally {
      setBusy(null)
    }
  }

  const toggle = async (item: AdminService) => {
    setBusy(item.id)
    try {
      const { category: _category, ...rest } = item
      await api.admin.updateService(item.id, { ...rest, service_category_id: item.category_id, is_active: !item.is_active })
      await load()
      toast(item.is_active ? 'Servicio oculto del sitio.' : 'Servicio publicado de nuevo.', 'info')
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos actualizar el servicio.', 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Servicios"
        description="La carta que aparece en /servicios y en la reserva. Si archivás un servicio con turnos futuros, se oculta en vez de borrarse."
        action={
          <button type="button" onClick={() => setEditing('new')} className="btn-brass">
            <PlusIcon className="h-3.5 w-3.5" />
            Nuevo servicio
          </button>
        }
      />

      <SubTabs
        label="Secciones de servicios"
        value={section}
        onChange={setSection}
        tabs={serviceSections.map((t) => ({ key: t.key, label: t.label, count: loading ? undefined : t.key === 'services' ? items.length : categories.length }))}
      />

      {section === 'categories' && <ServiceCategoriesPanel categories={categories} onChanged={load} />}

      {editing && (
        <Modal title={editing === 'new' ? 'Nuevo servicio' : editing.name} subtitle={editing === 'new' ? 'Servicios' : 'Editar servicio'} onClose={() => setEditing(null)}>
          <ServiceForm
            key={editing === 'new' ? 'new' : editing.id}
            categories={categories}
            initial={editing === 'new' ? null : editing}
            onCancel={() => setEditing(null)}
            onSaved={async () => {
              setEditing(null)
              await load()
            }}
          />
        </Modal>
      )}

      {section === 'services' && (loading ? (
        <LoadingRows />
      ) : items.length === 0 ? (
        <EmptyState text="Todavía no hay servicios. Creá el primero." />
      ) : (
        <ScrollBox label="Lista de servicios">
        <div className="divide-y divide-bone/10">
          {items.map((item) => (
            <div key={item.id} className="flex flex-wrap items-start justify-between gap-4 px-4 py-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className={`text-sm font-medium ${item.is_active ? '' : 'text-bone/40 line-through'}`}>
                    {item.name}
                  </p>
                  <Tag>{item.category?.name ?? 'sin categoría'}</Tag>
                  {item.is_featured && <Tag tone="brass">destacado</Tag>}
                  {!item.is_active && <Tag>oculto</Tag>}
                </div>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-bone/35">
                  {formatMoney(item.price_cents)} · {item.duration_min} min · orden {item.sort}
                </p>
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
                  Eliminar
                </button>
              </div>
            </div>
          ))}
        </div>
        </ScrollBox>
      ))}
    </div>
  )
}

export function ServiceCategoriesPanel({ categories, onChanged }: { categories: AdminServiceCategory[]; onChanged: () => Promise<void> }) {
  const { toast } = useToast()
  const [editing, setEditing] = useState<AdminServiceCategory | 'new' | null>(null)
  const [draft, setDraft] = useState({ name: '', description: '', sort: '0' })
  const [busy, setBusy] = useState(false)

  const open = (target: AdminServiceCategory | 'new') => {
    setEditing(target)
    setDraft(
      target === 'new'
        ? { name: '', description: '', sort: String(categories.length + 1) }
        : { name: target.name, description: target.description ?? '', sort: String(target.sort) },
    )
  }

  const run = async (action: () => Promise<{ message: string }>) => {
    setBusy(true)
    try {
      const result = await action()
      toast(result.message)
      setEditing(null)
      await onChanged()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar la categoría.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const save = (event: FormEvent) => {
    event.preventDefault()
    const payload = { name: draft.name, description: draft.description || null, sort: Number(draft.sort) || 0 }
    void run(() =>
      editing && editing !== 'new'
        ? api.admin.updateServiceCategory(editing.id, payload)
        : api.admin.createServiceCategory(payload),
    )
  }

  return (
    <Card
      title="Categorías"
      description="Agrupan los servicios en /servicios. Una categoría oculta no se muestra y sus servicios aparecen en “Otros”. Para borrar una categoría, primero pasá sus servicios a otra."
    >
      {categories.length === 0 ? (
        <p className="text-sm text-bone/45">Todavía no hay categorías. Los servicios se muestran todos juntos.</p>
      ) : (
        <div className="divide-y divide-bone/10 border-y border-bone/10">
          {categories.map((category) => (
            <div key={category.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className={`text-sm font-medium ${category.is_active ? '' : 'text-bone/40 line-through'}`}>{category.name}</p>
                  <Tag>{category.services_count} servicio(s)</Tag>
                  {!category.is_active && <Tag>oculta</Tag>}
                </div>
                {category.description && <p className="mt-1 text-xs text-bone/40">{category.description}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(() =>
                      api.admin.updateServiceCategory(category.id, {
                        name: category.name,
                        description: category.description,
                        sort: category.sort,
                        is_active: !category.is_active,
                      }),
                    )
                  }
                  className="border border-bone/20 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/60 transition-colors hover:border-bone hover:text-bone disabled:opacity-40"
                >
                  {category.is_active ? 'Ocultar' : 'Mostrar'}
                </button>
                <button
                  type="button"
                  onClick={() => open(category)}
                  className="inline-flex items-center gap-1.5 border border-bone/20 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/60 transition-colors hover:border-bone hover:text-bone"
                >
                  <PencilSquareIcon className="h-3.5 w-3.5" />
                  Editar
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run(() => api.admin.deleteServiceCategory(category.id))}
                  className="inline-flex items-center gap-1.5 border border-red-500/30 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-red-200/70 transition-colors hover:border-red-400 hover:text-red-200 disabled:opacity-40"
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                  Borrar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing ? (
        <form onSubmit={save} className="mt-4 grid gap-4 border border-brass/40 p-4 sm:grid-cols-[1fr_2fr_100px]">
          <Field label="Nombre" value={draft.name} onChange={(name) => setDraft((d) => ({ ...d, name }))} required />
          <Field label="Descripción" value={draft.description} onChange={(description) => setDraft((d) => ({ ...d, description }))} />
          <Field label="Orden" type="number" value={draft.sort} onChange={(sort) => setDraft((d) => ({ ...d, sort }))} min={0} />
          <div className="flex flex-wrap gap-2 sm:col-span-3">
            <button type="submit" disabled={busy} className="btn-brass disabled:opacity-50">
              {editing === 'new' ? 'Crear categoría' : 'Guardar categoría'}
              <CheckIcon className="h-3.5 w-3.5" />
            </button>
            <button type="button" onClick={() => setEditing(null)} className="btn-outline-light">
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => open('new')}
          className="mt-4 inline-flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/50 hover:text-brass"
        >
          <PlusIcon className="h-3.5 w-3.5" /> Nueva categoría
        </button>
      )}
    </Card>
  )
}

export function ServiceForm({
  initial,
  categories,
  onCancel,
  onSaved,
}: {
  initial: AdminService | null
  categories: AdminServiceCategory[]
  onCancel: () => void
  onSaved: () => Promise<void>
}) {
  const { toast } = useToast()
  const [draft, setDraft] = useState<ServiceDraft>(
    initial
      ? {
          name: initial.name,
          description: initial.description ?? '',
          duration_min: String(initial.duration_min),
          price: (initial.price_cents / 100).toFixed(2),
          category_id: initial.category_id ? String(initial.category_id) : '',
          is_featured: initial.is_featured,
          is_active: initial.is_active,
          sort: String(initial.sort),
        }
      : emptyService,
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const set = (patch: Partial<ServiceDraft>) => setDraft((current) => ({ ...current, ...patch }))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError(null)

    const payload = {
      name: draft.name,
      description: draft.description,
      duration_min: Number(draft.duration_min),
      price_cents: Math.round(Number(draft.price) * 100),
      service_category_id: draft.category_id ? Number(draft.category_id) : null,
      is_featured: draft.is_featured,
      is_active: draft.is_active,
      sort: Number(draft.sort) || 0,
    }

    try {
      const result = initial
        ? await api.admin.updateService(initial.id, payload)
        : await api.admin.createService(payload)
      toast(result.message)
      await onSaved()
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar el servicio.'
      setError(message)
      toast(message, 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre" value={draft.name} onChange={(value) => set({ name: value })} required />
        <Select
          label="Categoría"
          value={draft.category_id}
          onChange={(value) => set({ category_id: value })}
          options={[
            ['', 'Sin categoría'],
            ...categories.map((category): [string, string] => [
              String(category.id),
              category.is_active ? category.name : `${category.name} (oculta)`,
            ]),
          ]}
        />
        <Field
          label="Precio (Q)"
          type="number"
          value={draft.price}
          onChange={(value) => set({ price: value })}
          min={0}
          step="0.01"
          required
        />
        <Field
          label="Duración (min)"
          type="number"
          value={draft.duration_min}
          onChange={(value) => set({ duration_min: value })}
          min={5}
          max={300}
          required
        />
        <Field
          label="Orden"
          type="number"
          value={draft.sort}
          onChange={(value) => set({ sort: value })}
          min={0}
        />
        <div className="flex flex-wrap items-end gap-4">
          <Toggle label="Destacado en el inicio" checked={draft.is_featured} onChange={(value) => set({ is_featured: value })} />
          <Toggle label="Visible en el sitio" checked={draft.is_active} onChange={(value) => set({ is_active: value })} />
        </div>
      </div>

      <div className="mt-4">
        <TextArea label="Descripción" value={draft.description} onChange={(value) => set({ description: value })} rows={2} />
      </div>

      <div className="sticky -bottom-5 -mx-5 -mb-5 mt-2 border-t border-bone/10 bg-ink px-5 pb-5">
        <FormActions error={error} saving={saving} onCancel={onCancel} />
      </div>
    </form>
  )
}

/* ------------------------------------------------------------------ */
/* Equipo                                                              */
/* ------------------------------------------------------------------ */
