// Admin · GalleryTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { EyeIcon, EyeSlashIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import type { AdminGalleryItem } from '../../types'
import { EmptyState, Field, FormActions, ImageField, LoadingRows, Modal, ScrollBox, SectionHeader, Toggle } from './ui'

export type GalleryDraft = {
  image_url: string
  caption: string
  tag: string
  sort: string
  is_active: boolean
}

export const emptyGallery: GalleryDraft = { image_url: '', caption: '', tag: 'Studio', sort: '0', is_active: true }

type Visibility = 'all' | 'active' | 'hidden'
const visibilityFilters: { key: Visibility; label: string }[] = [
  { key: 'all', label: 'Todas' },
  { key: 'active', label: 'Publicadas' },
  { key: 'hidden', label: 'Ocultas' },
]

export function GalleryTab() {
  const { toast } = useToast()
  const [items, setItems] = useState<AdminGalleryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<AdminGalleryItem | 'new' | null>(null)
  const [busy, setBusy] = useState<number | null>(null)
  const [visibility, setVisibility] = useState<Visibility>('all')
  const [tag, setTag] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await api.admin.gallery()
      setItems(result.data)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar la galería.', 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    void load()
  }, [load])

  const remove = async (item: AdminGalleryItem) => {
    if (!window.confirm(`¿Borrar la foto${item.caption ? ` «${item.caption}»` : ''}? Esto no se puede deshacer; para sacarla del sitio sin perderla, ocultala.`)) return false
    setBusy(item.id)
    try {
      const result = await api.admin.deleteGallery(item.id)
      toast(result.message, 'info')
      setItems((current) => current.filter((x) => x.id !== item.id))
      return true
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos eliminar la foto.', 'error')
      return false
    } finally {
      setBusy(null)
    }
  }

  const toggle = async (item: AdminGalleryItem) => {
    setBusy(item.id)
    try {
      await api.admin.updateGallery(item.id, { ...item, is_active: !item.is_active })
      setItems((current) => current.map((x) => (x.id === item.id ? { ...x, is_active: !item.is_active } : x)))
      toast(item.is_active ? 'Foto oculta del sitio.' : 'Foto publicada de nuevo.', 'info')
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos actualizar la foto.', 'error')
    } finally {
      setBusy(null)
    }
  }

  const counts = { all: items.length, active: items.filter((i) => i.is_active).length, hidden: items.filter((i) => !i.is_active).length }
  const tags = Array.from(new Set(items.map((i) => i.tag).filter((t): t is string => !!t))).sort((a, b) => a.localeCompare(b, 'es'))
  const visible = items.filter(
    (i) => (visibility === 'all' || (visibility === 'active') === i.is_active) && (!tag || i.tag === tag),
  )

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Galería"
        description="Las fotos de /galeria y del archivo del inicio. Podés subir imágenes nuevas o usar una ruta del sitio."
        action={
          <button type="button" onClick={() => setEditing('new')} className="btn-brass">
            <PlusIcon className="h-3.5 w-3.5" />
            Nueva foto
          </button>
        }
      />

      {!loading && items.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1" role="group" aria-label="Filtrar por visibilidad">
            {visibilityFilters.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={visibility === f.key}
                onClick={() => setVisibility(f.key)}
                className={`shrink-0 border px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] transition-colors ${
                  visibility === f.key ? 'border-brass bg-brass/10 text-brass' : 'border-bone/15 text-bone/50 hover:border-bone/40 hover:text-bone'
                }`}
              >
                {f.label} <span className="opacity-60">{counts[f.key]}</span>
              </button>
            ))}
          </div>
          {tags.length > 1 && (
            <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Filtrar por etiqueta" className="field-light w-auto py-1.5 text-xs [color-scheme:dark]">
              <option value="">Todas las etiquetas</option>
              {tags.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          )}
        </div>
      )}

      {loading ? (
        <LoadingRows />
      ) : items.length === 0 ? (
        <EmptyState text="La galería está vacía. Subí la primera foto." />
      ) : visible.length === 0 ? (
        <EmptyState text="No hay fotos con ese filtro." />
      ) : (
        <ScrollBox label="Fotos de la galería" className="p-3">
          {/* Miniaturas: 2 por fila en celular (antes una foto a todo el ancho), más en pantallas grandes. */}
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {visible.map((item) => (
              <li key={item.id} className="group relative border border-bone/12 bg-white/[0.02]">
                <button type="button" onClick={() => setEditing(item)} className="block w-full text-left" aria-label={`Editar ${item.caption || 'foto'}`}>
                  <span className="relative block aspect-square overflow-hidden bg-bone/5">
                    <img
                      src={item.image_url}
                      alt={item.caption ?? 'Foto de la galería'}
                      className={`h-full w-full object-cover transition-transform group-hover:scale-[1.03] ${item.is_active ? '' : 'opacity-40 grayscale'}`}
                      loading="lazy"
                    />
                    {!item.is_active && (
                      <span className="absolute left-2 top-2 bg-ink/90 px-2 py-1 font-mono text-[8px] uppercase tracking-[0.14em] text-bone/70">Oculta</span>
                    )}
                  </span>
                  <span className="block p-2">
                    <span className="block truncate text-xs">{item.caption || 'Sin pie de foto'}</span>
                    <span className="mt-0.5 block truncate font-mono text-[8px] uppercase tracking-[0.12em] text-bone/35">
                      {item.tag || 'Sin etiqueta'} · orden {item.sort}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void toggle(item)}
                  disabled={busy === item.id}
                  aria-label={item.is_active ? 'Ocultar del sitio' : 'Publicar en el sitio'}
                  title={item.is_active ? 'Ocultar del sitio' : 'Publicar en el sitio'}
                  className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center border border-bone/25 bg-ink/85 text-bone/70 backdrop-blur transition-colors hover:border-brass hover:text-brass disabled:opacity-40"
                >
                  {item.is_active ? <EyeSlashIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-3 font-mono text-[9px] uppercase tracking-[0.14em] text-bone/35">{visible.length} foto(s)</p>
        </ScrollBox>
      )}

      {editing && (
        <Modal title={editing === 'new' ? 'Nueva foto' : editing.caption || 'Editar foto'} subtitle="Galería" onClose={() => setEditing(null)}>
          <GalleryForm
            key={editing === 'new' ? 'new' : editing.id}
            initial={editing === 'new' ? null : editing}
            onCancel={() => setEditing(null)}
            onDelete={editing === 'new' ? undefined : async () => {
              if (await remove(editing)) setEditing(null)
            }}
            onSaved={async () => {
              setEditing(null)
              await load()
            }}
          />
        </Modal>
      )}
    </div>
  )
}

export function GalleryForm({
  initial,
  onCancel,
  onSaved,
  onDelete,
}: {
  initial: AdminGalleryItem | null
  onCancel: () => void
  onSaved: () => Promise<void>
  onDelete?: () => Promise<void>
}) {
  const { toast } = useToast()
  const [draft, setDraft] = useState<GalleryDraft>(
    initial
      ? {
          image_url: initial.image_url,
          caption: initial.caption ?? '',
          tag: initial.tag ?? '',
          sort: String(initial.sort),
          is_active: initial.is_active,
        }
      : emptyGallery,
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const set = (patch: Partial<GalleryDraft>) => setDraft((current) => ({ ...current, ...patch }))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError(null)

    if (!draft.image_url.trim()) {
      setSaving(false)
      setError('Subí una imagen o pegá una ruta válida.')
      return
    }

    const payload = {
      image_url: draft.image_url,
      caption: draft.caption,
      tag: draft.tag,
      sort: Number(draft.sort) || 0,
      is_active: draft.is_active,
    }

    try {
      const result = initial
        ? await api.admin.updateGallery(initial.id, payload)
        : await api.admin.createGallery(payload)
      toast(result.message)
      await onSaved()
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar la foto.'
      setError(message)
      toast(message, 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit}>
      <div>
        <ImageField label="Imagen" value={draft.image_url} onChange={(value) => set({ image_url: value })} />
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Pie de foto" value={draft.caption} onChange={(value) => set({ caption: value })} />
        <Field label="Etiqueta" value={draft.tag} onChange={(value) => set({ tag: value })} placeholder="Studio, Detalle…" />
        <Field
          label="Orden"
          type="number"
          value={draft.sort}
          onChange={(value) => set({ sort: value })}
          min={0}
        />
        <div className="flex items-end">
          <Toggle label="Visible en el sitio" checked={draft.is_active} onChange={(value) => set({ is_active: value })} />
        </div>
      </div>

      {/* Pegado al pie de la ventana; borrar queda aparte, a la derecha. */}
      <div className="sticky -bottom-5 -mx-5 -mb-5 mt-2 flex flex-wrap items-end justify-between gap-3 border-t border-bone/10 bg-ink px-5 pb-5">
        <FormActions error={error} saving={saving} onCancel={onCancel} />
        {onDelete && (
          <button
            type="button"
            onClick={() => void onDelete()}
            className="inline-flex items-center gap-1.5 border border-red-500/30 px-3 py-2 font-mono text-[9px] uppercase tracking-[0.12em] text-red-200/70 hover:border-red-400 hover:text-red-200"
          >
            <TrashIcon className="h-3.5 w-3.5" />
            Borrar foto
          </button>
        )}
      </div>
    </form>
  )
}

/* ------------------------------------------------------------------ */
/* Tienda                                                              */
/* ------------------------------------------------------------------ */
