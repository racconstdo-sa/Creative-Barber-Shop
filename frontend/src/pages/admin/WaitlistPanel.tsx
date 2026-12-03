// Admin · Lista de espera (dentro de Citas): quién espera un lugar y a quién ya se avisó.
import { useCallback, useEffect, useState } from 'react'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import { formatDate, formatDateTime } from '../../lib/format'
import type { AdminWaitlistEntry } from '../../types'
import { Card, EmptyState, LoadingRows, Tag } from './ui'
import { waLink } from '../../data/site'
import { formatPhone } from '../../lib/phone'

const statusText: Record<AdminWaitlistEntry['status'], string> = {
  waiting: 'esperando',
  notified: 'avisado',
  expired: 'vencido',
  cancelled: 'quitado',
}

export function WaitlistPanel() {
  const { toast } = useToast()
  const [items, setItems] = useState<AdminWaitlistEntry[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.admin.waitlist()
      setItems(res.data.filter((e) => e.status === 'waiting' || e.status === 'notified'))
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar la lista de espera.', 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    void load()
  }, [load])

  const remove = async (entry: AdminWaitlistEntry) => {
    try {
      const res = await api.admin.removeWaitlist(entry.id)
      toast(res.message, 'info')
      await load()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos quitarlo.', 'error')
    }
  }

  return (
    <Card
      title="Lista de espera"
      description="Clientes que quieren un día lleno. Cuando se cancela o mueve un turno, a los que entran en el horario liberado les llega un aviso con el enlace para reservar."
    >
      {loading ? (
        <LoadingRows />
      ) : items.length === 0 ? (
        <EmptyState text="Nadie en la lista de espera." />
      ) : (
        <div className="divide-y divide-bone/10 border-y border-bone/10">
          {items.map((e) => (
            <div key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium">{e.customer_name}</p>
                  <Tag tone={e.status === 'notified' ? 'brass' : 'muted'}>{statusText[e.status]}</Tag>
                </div>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-bone/40">
                  {formatDate(e.date)}
                  {e.time_from || e.time_to ? ` · ${e.time_from ?? '…'}–${e.time_to ?? '…'}` : ' · cualquier hora'} · {e.service?.name ?? '—'} ·{' '}
                  {e.barber?.name ?? 'cualquier barbero'}
                </p>
                <p className="text-xs text-bone/45">
                  {formatPhone(e.customer_phone)}
                  {e.customer_email ? ` · ${e.customer_email}` : ''}
                  {e.notified_at ? ` · avisado ${formatDateTime(e.notified_at)}` : ''}
                </p>
              </div>
              <div className="flex gap-2">
                {waLink(e.customer_phone) && (
                  <a
                    href={waLink(e.customer_phone)}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-outline-light text-[9px]"
                  >
                    WhatsApp
                  </a>
                )}
                <button type="button" onClick={() => void remove(e)} className="btn-outline-light text-[9px]">
                  Quitar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
