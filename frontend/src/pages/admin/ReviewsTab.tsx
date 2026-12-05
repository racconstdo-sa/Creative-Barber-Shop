// Admin · Reseñas: moderación (publicar u ocultar) y promedio por barbero.
import { useCallback, useEffect, useState } from 'react'
import { useToast } from '../../context/ToastContext'
import { Stars } from '../../components/Stars'
import { api, ApiError } from '../../lib/api'
import { formatDateTime } from '../../lib/format'
import type { AdminReview } from '../../types'
import { EmptyState, LoadMore, LoadingRows, ScrollBox, SectionHeader, SubTabs, Tag, usePagedList, useRememberedTab } from './ui'

type Status = 'unpublished' | 'published' | 'all'
type ByBarber = { barber_id: number; barber_name: string; avg_rating: number; total: number }

// "Sin publicar" primero: es lo que hay que revisar.
const reviewTabs = [
  { key: 'unpublished', label: 'Sin publicar' },
  { key: 'published', label: 'Publicadas' },
  { key: 'all', label: 'Todas' },
  { key: 'barbers', label: 'Por barbero' },
] as const
type ReviewTabKey = (typeof reviewTabs)[number]['key']
const reviewTabKeys = reviewTabs.map((t) => t.key)

export function ReviewsTab() {
  const { toast } = useToast()
  const [tab, setTab] = useRememberedTab<ReviewTabKey>('reviews', reviewTabKeys)
  const [barberId, setBarberId] = useState<number | ''>('')
  const [summary, setSummary] = useState({ all: 0, published: 0, unpublished: 0 })
  const [byBarber, setByBarber] = useState<ByBarber[]>([])
  const [pending, setPending] = useState(0)
  const [box, setBox] = useState<HTMLDivElement | null>(null)

  // "Por barbero" no es una lista: mientras está abierta se siguen pidiendo los datos de "Todas"
  // (de ahí salen los promedios y las cantidades de las pestañas).
  const status: Status = tab === 'barbers' ? 'all' : tab
  const fetchPage = useCallback(
    (page: number) => api.admin.reviews({ status, barber_id: barberId || undefined, page, per_page: 20 }),
    [status, barberId],
  )
  const list = usePagedList(fetchPage, (cause) => toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar las reseñas.', 'error'))

  useEffect(() => {
    if (!list.last) return
    setSummary(list.last.summary)
    setByBarber(list.last.by_barber)
    setPending(list.last.pending_requests)
  }, [list.last])

  // Publicar u ocultar actualiza la fila en su lugar; si ya no corresponde a la pestaña, sale.
  const applyUpdate = (updated: AdminReview) => {
    if (status !== 'all' && updated.is_published !== (status === 'published')) {
      list.setItems((items) => items.filter((r) => r.id !== updated.id))
      list.setTotal((n) => n - 1)
    } else {
      list.setItems((items) => items.map((r) => (r.id === updated.id ? updated : r)))
    }
    setSummary((s) => (updated.is_published ? { ...s, published: s.published + 1, unpublished: s.unpublished - 1 } : { ...s, published: s.published - 1, unpublished: s.unpublished + 1 }))
  }

  const barberName = byBarber.find((b) => b.barber_id === barberId)?.barber_name

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Reseñas"
        description="Después de cada corte se pide una reseña (Marca y contacto › Reglas y seña). Solo aparecen en el sitio las que publiques acá."
      />

      <SubTabs
        label="Reseñas por estado"
        value={tab}
        onChange={setTab}
        tabs={reviewTabs.map((t) => ({ key: t.key, label: t.label, count: t.key === 'barbers' ? undefined : summary[t.key] }))}
      />

      {tab === 'barbers' ? (
        <BarbersSummary
          rows={byBarber}
          pending={pending}
          loading={list.loading && byBarber.length === 0}
          onPick={(id) => {
            setBarberId(id)
            setTab('all')
          }}
        />
      ) : (
        <>
          {byBarber.length > 0 && (
            <label className="flex items-center gap-3">
              <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Barbero</span>
              <select
                value={barberId}
                onChange={(e) => setBarberId(e.target.value ? Number(e.target.value) : '')}
                className="field-light max-w-[240px] py-2 text-sm [color-scheme:dark]"
                aria-label="Filtrar por barbero"
              >
                <option value="">Todos los barberos</option>
                {byBarber.map((b) => <option key={b.barber_id} value={b.barber_id}>{b.barber_name}</option>)}
              </select>
            </label>
          )}

          {list.loading ? (
            <LoadingRows />
          ) : list.items.length === 0 ? (
            <EmptyState text={barberName ? `No hay reseñas de ${barberName} en esta pestaña.` : summary.all === 0 ? 'Todavía no hay reseñas.' : 'No hay reseñas en esta pestaña.'} />
          ) : (
            <ScrollBox ref={setBox} label="Lista de reseñas">
              <ul className="divide-y divide-bone/10">
                {list.items.map((review) => (
                  <ReviewRow key={review.id} review={review} onUpdated={applyUpdate} />
                ))}
              </ul>
              <LoadMore hasMore={list.hasMore} loading={list.loadingMore} onLoad={() => void list.loadMore()} root={box} total={list.total} shown={list.items.length} />
            </ScrollBox>
          )}
        </>
      )}
    </div>
  )
}

function ReviewRow({ review, onUpdated }: { review: AdminReview; onUpdated: (review: AdminReview) => void }) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  // Los comentarios largos se muestran recortados; se tocan para leerlos completos.
  const [expanded, setExpanded] = useState(false)
  const long = (review.comment?.length ?? 0) > 180

  const toggle = async () => {
    setBusy(true)
    try {
      const res = await api.admin.updateReview(review.id, !review.is_published)
      toast(res.message)
      onUpdated(res.review)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos actualizar la reseña.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Stars value={review.rating} />
          <p className="text-sm font-medium">{review.customer_name}</p>
          {review.is_published ? <Tag tone="brass">publicada</Tag> : <Tag>sin publicar</Tag>}
        </div>
        <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/40">
          {review.barber?.name ?? '—'} · {review.service ?? '—'}
          {review.appointment_code ? ` · ${review.appointment_code}` : ''}
          {review.submitted_at ? ` · ${formatDateTime(review.submitted_at)}` : ''}
        </p>
        {review.comment && (
          <p className={`mt-2 max-w-2xl text-sm leading-relaxed text-bone/70 ${long && !expanded ? 'line-clamp-2' : ''}`}>
            “{review.comment}”
          </p>
        )}
        {long && (
          <button type="button" onClick={() => setExpanded((v) => !v)} className="mt-1 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/45 hover:text-brass">
            {expanded ? 'Ver menos' : 'Ver completo'}
          </button>
        )}
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={() => void toggle()}
        className={`${review.is_published ? 'btn-outline-light' : 'btn-brass'} shrink-0 self-start px-3 py-2 text-[9px] disabled:opacity-40`}
      >
        {review.is_published ? 'Ocultar del sitio' : 'Publicar en el sitio'}
      </button>
    </li>
  )
}

function BarbersSummary({ rows, pending, loading, onPick }: { rows: ByBarber[]; pending: number; loading: boolean; onPick: (barberId: number) => void }) {
  if (loading) return <LoadingRows />
  return (
    <div className="space-y-3">
      <p className="text-xs text-bone/45">
        Promedio de todas las reseñas recibidas. {pending} pedido(s) de reseña esperando respuesta. Tocá un barbero para ver sus reseñas.
      </p>
      {rows.length === 0 ? (
        <EmptyState text="Todavía no hay reseñas." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {rows.map((row) => (
            <button
              key={row.barber_id}
              type="button"
              onClick={() => onPick(row.barber_id)}
              className="border border-bone/10 p-3 text-left transition-colors hover:border-brass/50"
            >
              <p className="text-sm font-medium">{row.barber_name}</p>
              <p className="mt-1 flex items-center gap-2 text-xs text-bone/55">
                <Stars value={row.avg_rating} /> {row.avg_rating.toFixed(1)} · {row.total}
              </p>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
