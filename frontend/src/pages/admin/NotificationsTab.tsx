// Admin · NotificationsTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import type { AdminNotificationLog, WhatsAppStatus } from '../../types'
import { Card, EmptyState, LoadMore, LoadingRows, ScrollBox, SectionHeader, SubTabs, usePagedList, useRememberedTab } from './ui'
import { formatDateTimeFull } from '../../lib/format'
import { MessageTemplatesCard } from './MessageTemplatesCard'
import { NotificationRulesCard } from './NotificationRulesCard'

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

  if (hidden) return <EmptyState text="Tu usuario no tiene permiso para configurar WhatsApp." />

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

const notificationSections = [
  { key: 'log', label: 'Registro' },
  { key: 'rules', label: 'Reglas' },
  { key: 'templates', label: 'Mensajes' },
  { key: 'whatsapp', label: 'WhatsApp' },
] as const
type NotificationSection = (typeof notificationSections)[number]['key']
const allSectionKeys = notificationSections.map((t) => t.key)
// Sin permiso de configuración solo se ve el registro.
const logOnlyKeys: NotificationSection[] = ['log']

const channelLabels: Record<string, string> = { whatsapp: 'WhatsApp', email: 'Correo', system: 'Interno' }
// Por qué un aviso quedó pendiente u omitido, en vez de un "Pendiente" sin explicación.
const skipReasons: Record<string, string> = {
  mail_not_configured: 'No salió: el correo del servidor no está configurado.',
  recipient_invalid: 'No salió: el teléfono o correo no es válido.',
  whatsapp_not_configured: 'WhatsApp no está configurado: usá «Mandar a mano».',
  whatsapp_disconnected: 'WhatsApp estaba desconectado: se reintenta al volver a vincularlo.',
  whatsapp_expired: 'WhatsApp no lo mandó a tiempo: usá «Mandar a mano» o reintentá.',
}

const statusTone: Record<string, string> = { logged: 'text-bone/60', queued: 'text-amber-200', sent: 'text-emerald-300', failed: 'text-red-300', skipped: 'text-bone/40' }
const statusLabels: Record<string, string> = { logged: 'Pendiente', queued: 'En cola', sent: 'Enviado', failed: 'Falló', skipped: 'Omitido' }
// Filtros del registro; "Falló" y "Pendiente" primero porque son los que piden acción.
const statusFilters = [
  { key: '', label: 'Todos', count: 'all' },
  { key: 'failed', label: 'Fallaron', count: 'failed' },
  { key: 'logged', label: 'Pendientes', count: 'logged' },
  { key: 'queued', label: 'En cola', count: 'queued' },
  { key: 'sent', label: 'Enviados', count: 'sent' },
] as const

/** canConfigure: puede tocar reglas, mensajes y WhatsApp (permiso settings.manage). */
export function NotificationsTab({ canConfigure = false }: { canConfigure?: boolean }) {
  const { toast } = useToast()
  const sectionKeys = canConfigure ? allSectionKeys : logOnlyKeys
  const [section, setSection] = useRememberedTab<NotificationSection>('notifications', sectionKeys)
  const [focusTemplate, setFocusTemplate] = useState<string | null>(null)
  // Por si quedó recordada una sección que ya no corresponde (p. ej. cambió el permiso).
  const active: NotificationSection = sectionKeys.includes(section) ? section : 'log'
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [summary, setSummary] = useState<Record<string, number>>({})
  const [busy, setBusy] = useState<number | 'pending' | null>(null)
  const [box, setBox] = useState<HTMLDivElement | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setQ(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const fetchPage = useCallback((page: number) => api.admin.notificationLogs({ q, status, page, per_page: 25 }), [q, status])
  const list = usePagedList(fetchPage, (cause) => toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar notificaciones.', 'error'))

  useEffect(() => {
    if (list.last) setSummary(list.last.summary)
  }, [list.last])

  const sendOne = async (n: AdminNotificationLog) => {
    setBusy(n.id)
    try {
      const res = await api.admin.sendNotification(n.id)
      list.setItems((prev) => prev.map((x) => (x.id === n.id ? res.data : x)))
      if (res.data.status !== n.status) {
        setSummary((s) => ({ ...s, [n.status]: Math.max(0, (s[n.status] ?? 0) - 1), [res.data.status]: (s[res.data.status] ?? 0) + 1 }))
      }
      toast(res.message)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos enviar.', 'error')
    } finally {
      setBusy(null)
    }
  }

  const sendPending = async () => {
    setBusy('pending')
    try {
      const res = await api.admin.sendPendingNotifications(25)
      toast(res.message)
      await list.reload()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos procesar pendientes.', 'error')
    } finally {
      setBusy(null)
    }
  }

  const actionable = (summary.failed ?? 0) + (summary.logged ?? 0)

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Notificaciones"
        description="Avisos a clientes, al equipo y a los barberos por WhatsApp o correo."
        action={
          active === 'log' && (
            <button type="button" onClick={() => void sendPending()} disabled={busy === 'pending'} className="btn-brass disabled:opacity-40">
              {busy === 'pending' ? 'Procesando…' : 'Enviar pendientes'}
            </button>
          )
        }
      />

      <SubTabs
        label="Secciones de notificaciones"
        value={active}
        onChange={(next) => { setSection(next); if (next !== 'templates') setFocusTemplate(null) }}
        tabs={notificationSections.filter((t) => sectionKeys.includes(t.key)).map((t) => ({ key: t.key, label: t.label, alert: t.key === 'log' && (summary.failed ?? 0) > 0 }))}
      />

      {active === 'rules' && <NotificationRulesCard onEditText={(key) => { setFocusTemplate(key); setSection('templates') }} />}
      {active === 'whatsapp' && <WhatsAppCard />}
      {active === 'templates' && <MessageTemplatesCard focusKey={focusTemplate} />}

      {active === 'log' && (
        <>
          <p className="text-xs text-bone/45">
            Eventos de citas, pedidos y recordatorios. Podés reintentar envíos fallidos o pendientes.
            {actionable > 0 && <span className="text-bone/70"> Hay {actionable} sin enviar.</span>}
          </p>

          <label className="relative block">
            <span className="sr-only">Buscar notificación</span>
            <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-bone/35" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por tipo, destinatario o asunto" className="field-light pl-9" />
          </label>

          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1" role="group" aria-label="Filtrar por estado">
            {statusFilters.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={status === f.key}
                onClick={() => setStatus(f.key)}
                className={`shrink-0 border px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] transition-colors ${
                  status === f.key ? 'border-brass bg-brass/10 text-brass' : 'border-bone/15 text-bone/50 hover:border-bone/40 hover:text-bone'
                }`}
              >
                {f.label} <span className="opacity-60">{summary[f.count] ?? 0}</span>
              </button>
            ))}
          </div>

          {list.loading ? (
            <LoadingRows />
          ) : list.items.length === 0 ? (
            <EmptyState text={q || status ? 'No hay notificaciones con ese filtro.' : 'No hay notificaciones registradas.'} />
          ) : (
            <ScrollBox ref={setBox} label="Registro de notificaciones">
              <ul className="divide-y divide-bone/10">
                {list.items.map((n) => (
                  <li key={n.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-sm font-medium" title={n.type}>{n.type_label ?? n.type}</span>
                        <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-bone/35">{channelLabels[n.channel] ?? n.channel}</span>
                        <span className={`font-mono text-[9px] uppercase tracking-[0.12em] ${statusTone[n.status] || 'text-bone/60'}`}>{statusLabels[n.status] ?? n.status}</span>
                      </p>
                      <p className="mt-0.5 break-all font-mono text-[10px] text-bone/40">
                        {n.recipient || '—'} · {n.created_at ? formatDateTimeFull(n.created_at) : '—'}
                      </p>
                      <p className="mt-1 text-xs text-bone/70">{n.subject || '—'}</p>
                      {n.body && <p className="mt-0.5 line-clamp-2 text-xs text-bone/45">{n.body}</p>}
                      {typeof n.meta?.error === 'string' && n.status === 'failed' && <p className="mt-1 text-xs text-red-300/80">{n.meta.error}</p>}
                      {typeof n.meta?.skip_reason === 'string' && ['logged', 'skipped'].includes(n.status) && skipReasons[n.meta.skip_reason] && (
                        <p className="mt-1 text-xs text-amber-200/70">{skipReasons[n.meta.skip_reason]}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      {typeof n.meta?.wa_link === 'string' && n.status !== 'sent' && (
                        <a href={n.meta.wa_link} target="_blank" rel="noreferrer" className="font-mono text-[9px] uppercase tracking-[0.12em] text-brass underline">
                          Mandar a mano
                        </a>
                      )}
                      {!['sent', 'queued'].includes(n.status) && (
                        <button type="button" disabled={busy === n.id} onClick={() => void sendOne(n)} className="border border-bone/20 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/60 hover:border-bone disabled:opacity-40">
                          {busy === n.id ? 'Enviando…' : n.status === 'failed' ? 'Reintentar' : 'Enviar'}
                        </button>
                      )}
                    </div>
                  </li>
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