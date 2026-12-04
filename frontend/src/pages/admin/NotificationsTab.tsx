// Admin · NotificationsTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import type { AdminNotificationLog, WhatsAppStatus } from '../../types'
import { Card, EmptyState, Field, LoadingRows, SectionHeader } from './ui'
import { formatDateTimeFull } from '../../lib/format'
import { MessageTemplatesCard } from './MessageTemplatesCard'
import { NotificationRulesCard } from './NotificationRulesCard'

type Section = 'log' | 'rules' | 'messages' | 'whatsapp'

const sections: { key: Section; label: string }[] = [
  { key: 'log', label: 'Registro' },
  { key: 'rules', label: 'Reglas' },
  { key: 'messages', label: 'Mensajes' },
  { key: 'whatsapp', label: 'WhatsApp' },
]

const waLabels: Record<string, string> = {
  connected: 'Conectado',
  qr_pending: 'Esperando escaneo',
  starting: 'Conectando…',
  disconnected: 'Desconectado',
  unreachable: 'Sin respuesta del servicio',
  not_configured: 'Sin configurar',
}

/** Vincular el WhatsApp de la barbería escaneando el QR, y ver cómo va la cola de envíos. */
function WhatsAppCard() {
  const { toast } = useToast()
  const [wa, setWa] = useState<WhatsAppStatus | null>(null)
  const [hidden, setHidden] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await api.admin.whatsappStatus()
      setWa(res.data)
    } catch (cause) {
      // Sin permiso para configurar: no se muestra la tarjeta.
      if (cause instanceof ApiError && cause.status === 403) setHidden(true)
    }
  }, [])

  const waiting = !wa || ['qr_pending', 'starting', 'disconnected', 'unreachable'].includes(wa.status)
  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), waiting ? 3000 : 15000)
    return () => window.clearInterval(timer)
  }, [load, waiting])

  const logout = async () => {
    if (!window.confirm('¿Desvincular este número? Los avisos dejan de salir por WhatsApp hasta que escanees otro código.')) return
    setBusy(true)
    try {
      const res = await api.admin.whatsappLogout()
      setWa(res.data)
      toast(res.message)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos desvincular el número.', 'error')
    } finally {
      setBusy(false)
    }
  }

  if (hidden) return null

  const tone = wa?.status === 'connected' ? 'bg-emerald-400' : wa?.status === 'qr_pending' || wa?.status === 'starting' ? 'bg-amber-300' : 'bg-red-400'

  return (
    <Card title="WhatsApp" description="Número desde el que salen los avisos a clientes y barberos.">
      {!wa ? <LoadingRows /> : (
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
          <div className="flex-1 space-y-3 text-sm">
            <p className="flex items-center gap-2">
              <span className={`inline-block h-2 w-2 rounded-full ${tone}`} />
              <span className="font-mono text-[11px] uppercase tracking-[0.14em]">{waLabels[wa.status] ?? wa.status}</span>
            </p>

            {wa.status === 'connected' && wa.me && (
              <p className="text-bone/70">
                {wa.me.name ? <span className="text-bone">{wa.me.name}</span> : null}
                {wa.me.number ? <span className="font-mono"> · +{wa.me.number}</span> : null}
              </p>
            )}
            {wa.status === 'qr_pending' && (
              <ol className="list-decimal space-y-1 pl-4 text-bone/60">
                <li>Abrí WhatsApp en el teléfono de la barbería.</li>
                <li>Tocá Dispositivos vinculados › Vincular un dispositivo.</li>
                <li>Escaneá este código.</li>
              </ol>
            )}
            {wa.status === 'starting' && <p className="text-bone/55">Abriendo la sesión. Puede tardar unos segundos.</p>}
            {wa.status === 'disconnected' && <p className="text-bone/55">Se perdió la sesión. En unos segundos aparece un código nuevo para escanear.</p>}
            {wa.status === 'unreachable' && <p className="text-bone/55">{wa.error ?? 'El servicio de WhatsApp no responde.'} Revisá que el contenedor whatsapp esté encendido.</p>}
            {wa.status === 'not_configured' && <p className="text-bone/55">Falta configurar WHATSAPP_SERVICE_URL y WHATSAPP_TOKEN en el servidor. Mientras tanto los avisos quedan con un enlace para mandarlos a mano.</p>}

            {wa.queue && wa.status === 'connected' && (
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-bone/45">
                {wa.queue.pending > 0
                  ? `${wa.queue.pending} en cola · próximo en ${wa.queue.next_send_in}s`
                  : 'Cola vacía'}
                {' · '}{wa.queue.sent_last_hour}/{wa.queue.max_per_hour} en la última hora
              </p>
            )}
            {wa.status === 'connected' && (
              <button type="button" onClick={() => void logout()} disabled={busy} className="border border-bone/20 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/60 hover:border-bone disabled:opacity-40">
                {busy ? 'Desvinculando…' : 'Desvincular número'}
              </button>
            )}
          </div>

          {wa.status === 'qr_pending' && wa.qr && (
            <img src={wa.qr} alt="Código QR para vincular WhatsApp" width={240} height={240} className="h-60 w-60 self-center bg-white p-2 sm:self-start" />
          )}
        </div>
      )}
    </Card>
  )
}

/** canConfigure: puede tocar reglas, mensajes y WhatsApp (permiso settings.manage). */
export function NotificationsTab({ canConfigure = false }: { canConfigure?: boolean }) {
  const [section, setSection] = useState<Section>('log')
  const [focusTemplate, setFocusTemplate] = useState<string | null>(null)
  const visible = canConfigure ? sections : sections.filter((s) => s.key === 'log')

  return (
    <div className="space-y-5">
      <SectionHeader title="Notificaciones" description="Avisos a clientes, al equipo y a los barberos por WhatsApp o correo." />
      {visible.length > 1 && (
        <div role="tablist" aria-label="Secciones de notificaciones" className="flex flex-wrap gap-1 border-b border-bone/10">
          {visible.map((s) => (
            <button
              key={s.key}
              type="button"
              role="tab"
              aria-selected={section === s.key}
              onClick={() => { setSection(s.key); if (s.key !== 'messages') setFocusTemplate(null) }}
              className={`-mb-px border-b-2 px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.14em] transition-colors ${section === s.key ? 'border-brass text-bone' : 'border-transparent text-bone/45 hover:text-bone'}`}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}
      {section === 'log' && <NotificationLogCard />}
      {section === 'rules' && <NotificationRulesCard onEditText={(key) => { setFocusTemplate(key); setSection('messages') }} />}
      {section === 'messages' && <MessageTemplatesCard focusKey={focusTemplate} />}
      {section === 'whatsapp' && <WhatsAppCard />}
    </div>
  )
}

function NotificationLogCard() {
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

  const statusTone: Record<string, string> = { logged: 'text-bone/60', queued: 'text-amber-200', sent: 'text-emerald-300', failed: 'text-red-300', skipped: 'text-bone/40' }
  const statusLabel: Record<string, string> = { logged: 'Pendiente', queued: 'En cola', sent: 'Enviado', failed: 'Falló', skipped: 'Omitido' }

  return (
    <Card title="Registro" description="Todo lo que se avisó o se intentó avisar. Podés reintentar envíos fallidos o pendientes.">
        <div className="mb-4 flex justify-end">
          <button type="button" onClick={() => void sendPending()} disabled={busy === 'pending'} className="btn-brass disabled:opacity-40">{busy === 'pending' ? 'Procesando...' : 'Enviar pendientes'}</button>
        </div>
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
                    <td className="py-3 pr-2 font-mono text-[10px] text-bone/45 whitespace-nowrap">{n.created_at ? formatDateTimeFull(n.created_at) : '—'}</td>
                    <td className="py-3 pr-2"><p className="font-medium">{n.type}</p><p className="font-mono text-[10px] text-bone/35">{n.channel}</p></td>
                    <td className="py-3 pr-2 text-bone/60 text-xs break-all">{n.recipient || '—'}</td>
                    <td className={`py-3 pr-2 font-mono text-[10px] uppercase tracking-[0.12em] ${statusTone[n.status] || 'text-bone/60'}`}>
                      {statusLabel[n.status] ?? n.status}
                      {typeof n.meta?.error === 'string' && n.status === 'failed' && <p className="mt-1 normal-case tracking-normal text-red-300/70">{n.meta.error}</p>}
                      {typeof n.meta?.wa_link === 'string' && n.status !== 'sent' && <a href={n.meta.wa_link} target="_blank" rel="noreferrer" className="mt-1 block normal-case tracking-normal text-brass underline">Mandar a mano</a>}
                    </td>
                    <td className="py-3 pr-2 text-xs text-bone/55"><p className="text-bone/75">{n.subject || '—'}</p><p className="mt-0.5 line-clamp-2">{n.body || ''}</p></td>
                    <td className="py-3">{!['sent', 'queued'].includes(n.status) && <button type="button" disabled={busy === n.id} onClick={() => void sendOne(n.id)} className="border border-bone/20 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/60 hover:border-bone disabled:opacity-40">{busy === n.id ? '...' : 'Enviar'}</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </Card>
  )
}
