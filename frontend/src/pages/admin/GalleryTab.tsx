// Admin · GalleryTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { PencilSquareIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import type { AdminGalleryItem } from '../../types'
import { EmptyState, Field, FormActions, ImageField, LoadingRows, SectionHeader, Toggle } from './ui'

export type GalleryDraft = {
  image_url: string
  caption: string
  tag: string
  sort: string
  is_active: boolean
}

export const emptyGallery: GalleryDraft = { image_url: '', caption: '', tag: 'Studio', sort: '0', is_active: true }

export function GalleryTab() {
  const { toast } = useToast()
  const [items, setItems] = useState<AdminGalleryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<AdminGalleryItem | 'new' | null>(null)
  const [busy, setBusy] = useState<number | null>(null)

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
    setBusy(item.id)
    try {
      const result = await api.admin.deleteGallery(item.id)
      toast(result.message, 'info')
      await load()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos eliminar la foto.', 'error')
    } finally {
      setBusy(null)
    }
  }

  const toggle = async (item: AdminGalleryItem) => {
    setBusy(item.id)
    try {
      await api.admin.updateGallery(item.id, { ...item, is_active: !item.is_active })
      await load()
      toast(item.is_active ? 'Foto oculta del sitio.' : 'Foto publicada de nuevo.', 'info')
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos actualizar la foto.', 'error')
    } finally {
      setBusy(null)
    }
  }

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

      {editing && (
        <GalleryForm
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
        <EmptyState text="La galería está vacía. Subí la primera foto." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <div key={item.id} className="border border-bone/12 bg-white/[0.02]">
              <div className="relative aspect-square overflow-hidden bg-bone/5">
                <img
                  src={item.image_url}
                  alt={item.caption ?? 'Foto de la galería'}
                  className={`h-full w-full object-cover ${item.is_active ? '' : 'opacity-40 grayscale'}`}
                  loading="lazy"
                />
                {!item.is_active && (
                  <span className="absolute left-2 top-2 bg-ink/90 px-2 py-1 font-mono text-[8px] uppercase tracking-[0.14em] text-bone/70">
                    Oculta
                  </span>
                )}
              </div>
              <div className="p-3">
                <p className="truncate text-sm">{item.caption || 'Sin pie de foto'}</p>
                <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/35">
                  {item.tag || 'Sin etiqueta'} · orden {item.sort}
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditing(item)}
                    className="inline-flex items-center gap-1 border border-bone/20 px-2 py-1 font-mono text-[8px] uppercase tracking-[0.1em] text-bone/60 hover:border-bone hover:text-bone"
                  >
                    <PencilSquareIcon className="h-3 w-3" />
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggle(item)}
                    disabled={busy === item.id}
                    className="border border-bone/20 px-2 py-1 font-mono text-[8px] uppercase tracking-[0.1em] text-bone/60 hover:border-bone hover:text-bone disabled:opacity-40"
                  >
                    {item.is_active ? 'Ocultar' : 'Publicar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove(item)}
                    disabled={busy === item.id}
                    className="inline-flex items-center gap-1 border border-red-500/30 px-2 py-1 font-mono text-[8px] uppercase tracking-[0.1em] text-red-200/70 hover:border-red-400 hover:text-red-200 disabled:opacity-40"
                  >
                    <TrashIcon className="h-3 w-3" />
                    Borrar
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function GalleryForm({
  initial,
  onCancel,
  onSaved,
}: {
  initial: AdminGalleryItem | null
  onCancel: () => void
  onSaved: () => Promise<void>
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
    <form onSubmit={submit} className="border border-brass/40 bg-white/[0.04] p-5 sm:p-6">
      <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-brass">
        {initial ? 'Editando foto' : 'Nueva foto'}
      </p>

      <div className="mt-4">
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

      <FormActions error={error} saving={saving} onCancel={onCancel} />
    </form>
  )
}

/* ------------------------------------------------------------------ */
/* Tienda                                                              */
/* ------------------------------------------------------------------ */
