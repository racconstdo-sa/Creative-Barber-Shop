import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, ApiError } from '../lib/api'
import { formatLongDate } from '../lib/format'
import { PageHero } from '../components/PageHero'
import { Stars } from '../components/Stars'
import type { ReviewInvite } from '../types'

const ratingWords = ['', 'Mal', 'Regular', 'Bien', 'Muy bien', 'Excelente']

/** /resena/:token — el enlace que le llega al cliente después del corte. */
export function Review() {
  const { token = '' } = useParams()
  const [invite, setInvite] = useState<ReviewInvite | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [done, setDone] = useState<string | null>(null)
  const [sending, setSending] = useState(false)

  useEffect(() => {
    api
      .reviewInvite(token)
      .then((res) => setInvite(res.review))
      .catch(() => setError('Este enlace no es válido.'))
  }, [token])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!rating) {
      setError('Elegí de 1 a 5 estrellas.')
      return
    }
    setSending(true)
    setError(null)
    try {
      const res = await api.submitReview(token, { rating, comment: comment || undefined })
      setDone(res.message)
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar tu reseña.')
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <PageHero eyebrow="Tu opinión" title="¿Cómo te fue?" />
      <section className="bg-bone py-14 sm:py-20">
        <div className="container-x max-w-xl">
          {!invite && !error && <p className="text-sm text-ink/50">Cargando…</p>}
          {error && !invite && <p className="text-sm text-red-700">{error}</p>}

          {invite && (done || invite.submitted) && (
            <div className="border border-ink/15 bg-paper p-8 text-center">
              <p className="font-display text-2xl font-extrabold">¡Gracias, {invite.first_name}!</p>
              <p className="mt-2 text-sm text-ink/60">{done ?? 'Ya recibimos tu reseña.'}</p>
              <Link to="/reservar" className="btn-solid mt-6">Reservar el próximo</Link>
            </div>
          )}

          {invite && !done && !invite.submitted && !invite.open && (
            <p className="border border-ink/15 bg-paper p-6 text-sm text-ink/60">Este enlace ya venció. ¡Gracias igual por venir!</p>
          )}

          {invite && !done && !invite.submitted && invite.open && (
            <form onSubmit={submit} className="border border-ink/15 bg-paper p-6 sm:p-8">
              <p className="text-sm text-ink/60">
                Hola {invite.first_name}. Tu {invite.service ?? 'corte'}
                {invite.barber ? ` con ${invite.barber.name}` : ''}
                {invite.date ? ` del ${formatLongDate(invite.date)}` : ''}:
              </p>
              <div className="mt-5 flex items-center gap-3">
                <Stars value={rating} onChange={setRating} size="h-9 w-9" />
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink/50">{ratingWords[rating]}</span>
              </div>
              <label className="mt-6 block">
                <span className="eyebrow mb-1.5 block">Contanos algo más (opcional)</span>
                <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={4} maxLength={600} className="field resize-y" />
              </label>
              {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
              <button type="submit" disabled={sending} className="btn-solid mt-6 disabled:opacity-50">
                {sending ? 'Enviando…' : 'Enviar reseña'}
              </button>
              <p className="mt-4 text-[11px] text-ink/40">Si la publicamos, se muestra solo tu nombre y la inicial del apellido.</p>
            </form>
          )}
        </div>
      </section>
    </>
  )
}
