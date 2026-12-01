// Admin · Reseñas: moderación (publicar u ocultar) y promedio por barbero.
import { useCallback, useEffect, useState } from 'react'
import { useToast } from '../../context/ToastContext'
import { Stars } from '../../components/Stars'
import { api, ApiError } from '../../lib/api'
import { formatDateTime } from '../../lib/format'
import type { AdminReview } from '../../types'
import { Card, EmptyState, LoadingRows, SectionHeader, Tag } from './ui'

type Filter = 'all' | 'unpublished' | 'published'

export function ReviewsTab() {
  const { toast } = useToast()
  const [filter, setFilter] = useState<Filter>('unpublished')
  const [items, setItems] = useState<AdminReview[]>([])
  const [byBarber, setByBarber] = useState<{ barber_id: number; barber_name: string; avg_rating: number; total: number }[]>([])
  const [pending, setPending] = useState(0)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<number | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.admin.reviews(filter)
      setItems(res.data)
      setByBarber(res.by_barber)
      setPending(res.pending_requests)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar las reseñas.', 'error')
    } finally {
      setLoading(false)
    }
  }, [filter, toast])

  useEffect(() => {
    void load()
  }, [load])

  const toggle = async (review: AdminReview) => {
    setBusy(review.id)
    try {
      const res = await api.admin.updateReview(review.id, !review.is_published)
      toast(res.message)
      await load()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos actualizar la reseña.', 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Reseñas"
        description="Después de cada corte se pide una reseña (Marca y contacto › Reglas de clientes). Solo aparecen en el sitio las que publiques acá."
        action={
          <div className="flex border border-bone/20">
            {([['unpublished', 'Sin publicar'], ['published', 'Publicadas'], ['all', 'Todas']] as const).map(([k, l]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] ${filter === k ? 'bg-bone text-ink' : 'text-bone/55 hover:text-bone'}`}
              >
                {l}
              </button>
            ))}
          </div>
        }
      />

      <Card title="Por barbero" description={`Promedio de todas las reseñas recibidas. ${pending} pedido(s) esperando respuesta.`}>
        {byBarber.length === 0 ? (
          <EmptyState text="Todavía no hay reseñas." />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {byBarber.map((row) => (
              <div key={row.barber_id} className="border border-bone/10 p-3">
                <p className="text-sm font-medium">{row.barber_name}</p>
                <p className="mt-1 flex items-center gap-2 text-xs text-bone/55">
                  <Stars value={row.avg_rating} /> {row.avg_rating.toFixed(1)} · {row.total}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>

      {loading ? (
        <LoadingRows />
      ) : items.length === 0 ? (
        <EmptyState text="No hay reseñas para este filtro." />
      ) : (
        <div className="space-y-3">
          {items.map((review) => (
            <div key={review.id} className="border border-bone/12 bg-white/[0.02] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Stars value={review.rating} />
                    <p className="text-sm font-medium">{review.customer_name}</p>
                    {review.is_published ? <Tag tone="brass">publicada</Tag> : <Tag>sin publicar</Tag>}
                  </div>
                  <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-bone/40">
                    {review.barber?.name ?? '—'} · {review.service ?? '—'} · {review.appointment_code ?? ''}
                    {review.submitted_at ? ` · ${formatDateTime(review.submitted_at)}` : ''}
                  </p>
                  {review.comment && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-bone/70">“{review.comment}”</p>}
                </div>
                <button
                  type="button"
                  disabled={busy === review.id}
                  onClick={() => void toggle(review)}
                  className={`${review.is_published ? 'btn-outline-light' : 'btn-brass'} text-[9px] disabled:opacity-40`}
                >
                  {review.is_published ? 'Ocultar del sitio' : 'Publicar en el sitio'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
