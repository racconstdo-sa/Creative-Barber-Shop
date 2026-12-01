// Admin · NotificationsTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import type { AdminNotificationLog } from '../../types'
import { Card, EmptyState, Field, LoadingRows, SectionHeader } from './ui'

export function NotificationsTab() {
  const { toast } = useToast()
  const [items, setItems] = useState<AdminNotificationLog[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState<number | 'pending' | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.admin.notificationLogs({ q: q || undefined, per_page: 50 })
      setItems(res.data)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar notificaciones.', 'error')
    } finally {
      setLoading(false)
    }
  }, [q, toast])

  useEffect(() => { void load() }, [load])

  const sendOne = async (id: number) => {
    setBusy(id)
    try {
      const res = await api.admin.sendNotification(id)
      setItems((prev) => prev.map((n) => n.id === id ? res.data : n))
      toast(res.message)
    } catch (cause) { toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos enviar.', 'error') }
    finally { setBusy(null) }
  }

  const sendPending = async () => {
    setBusy('pending')
    try {
      const res = await api.admin.sendPendingNotifications(25)
      toast(res.message)
      await load()
    } catch (cause) { toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos procesar pendientes.', 'error') }
    finally { setBusy(null) }
  }

  const statusTone: Record<string, string> = { logged: 'text-bone/60', sent: 'text-emerald-300', failed: 'text-red-300', skipped: 'text-bone/40' }

  return (
    <div className="space-y-5">
      <SectionHeader title="Notificaciones" description="Log operativo y envío real por email/WhatsApp webhook cuando estén configurados." action={<button type="button" onClick={() => void sendPending()} disabled={busy === 'pending'} className="btn-brass disabled:opacity-40">{busy === 'pending' ? 'Procesando...' : 'Enviar pendientes'}</button>} />
      <Card title="Registro" description="Eventos de citas, pedidos y recordatorios. Podés reintentar envíos fallidos o pendientes.">
        <form onSubmit={(e) => { e.preventDefault(); void load() }} className="mb-4 flex gap-3">
          <div className="flex-1"><Field label="Buscar" value={q} onChange={setQ} placeholder="Tipo, destinatario, asunto..." /></div>
          <div className="flex items-end"><button type="submit" className="btn-brass">Buscar</button></div>
        </form>
        {loading ? <LoadingRows /> : items.length === 0 ? <EmptyState text="No hay notificaciones registradas." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-bone/10 text-left font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40"><th className="py-2 pr-2">Fecha</th><th className="py-2 pr-2">Tipo</th><th className="py-2 pr-2">Destinatario</th><th className="py-2 pr-2">Estado</th><th className="py-2 pr-2">Detalle</th><th className="py-2">Acción</th></tr></thead>
              <tbody>
                {items.map((n) => (
                  <tr key={n.id} className="border-b border-bone/5 align-top">
                    <td className="py-3 pr-2 font-mono text-[10px] text-bone/45 whitespace-nowrap">{n.created_at ? new Date(n.created_at).toLocaleString('es-GT') : '—'}</td>
                    <td className="py-3 pr-2"><p className="font-medium">{n.type}</p><p className="font-mono text-[10px] text-bone/35">{n.channel}</p></td>
                    <td className="py-3 pr-2 text-bone/60 text-xs break-all">{n.recipient || '—'}</td>
                    <td className={`py-3 pr-2 font-mono text-[10px] uppercase tracking-[0.12em] ${statusTone[n.status] || 'text-bone/60'}`}>{n.status}</td>
                    <td className="py-3 pr-2 text-xs text-bone/55"><p className="text-bone/75">{n.subject || '—'}</p><p className="mt-0.5 line-clamp-2">{n.body || ''}</p></td>
                    <td className="py-3">{n.status !== 'sent' && <button type="button" disabled={busy === n.id} onClick={() => void sendOne(n.id)} className="border border-bone/20 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/60 hover:border-bone disabled:opacity-40">{busy === n.id ? '...' : 'Enviar'}</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
