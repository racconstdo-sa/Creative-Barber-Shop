// Admin · AuditTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import type { AdminAuditLog } from '../../types'
import { Card, EmptyState, Field, LoadingRows, SectionHeader, Select, Tag } from './ui'
import { formatDateTimeFull } from '../../lib/format'

export const auditActionLabels: Record<string, string> = {
  'appointment.updated': 'Cita actualizada',
  'order.status_updated': 'Estado de pedido',
  'settings.updated': 'Configuración',
  'service.created': 'Servicio creado',
  'service.updated': 'Servicio actualizado',
  'service.archived': 'Servicio archivado',
  'service.deleted': 'Servicio eliminado',
  'barber.created': 'Barbero creado',
  'barber.updated': 'Barbero actualizado',
  'barber.archived': 'Barbero archivado',
  'barber.deleted': 'Barbero eliminado',
  'product.created': 'Producto creado',
  'product.updated': 'Producto actualizado',
  'product.archived': 'Producto archivado',
  'gallery.created': 'Foto agregada',
  'gallery.updated': 'Foto actualizada',
  'gallery.deleted': 'Foto eliminada',
  'reward.created': 'Premio creado',
  'reward.updated': 'Premio actualizado',
  'reward.archived': 'Premio archivado',
  'user.role_updated': 'Rol de usuario actualizado',
  'barber_block.created': 'Bloqueo de agenda creado',
  'barber_block.deleted': 'Bloqueo de agenda eliminado',
}

export function AuditTab() {
  const { toast } = useToast()
  const [items, setItems] = useState<AdminAuditLog[]>([])
  const [meta, setMeta] = useState({ current_page: 1, last_page: 1, per_page: 30, total: 0 })
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [action, setAction] = useState('')
  const [entityType, setEntityType] = useState('')
  const [expanded, setExpanded] = useState<number | null>(null)

  const load = useCallback(async (nextPage = 1) => {
    setLoading(true)
    try {
      const result = await api.admin.auditLogs({
        q: q || undefined,
        action: action || undefined,
        entity_type: entityType || undefined,
        page: nextPage,
        per_page: 30,
      })
      setItems(result.data)
      setMeta(result.meta)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar la bitácora.', 'error')
    } finally {
      setLoading(false)
    }
  }, [q, action, entityType, toast])

  useEffect(() => {
    void load(1)
  }, [load])

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Bitácora de auditoría"
        description="Registro de cambios importantes realizados desde el panel: citas, pedidos, configuración, catálogo y premios."
      />

      <Card title="Filtros" description="Buscá por acción, entidad o texto.">
        <form onSubmit={(e) => { e.preventDefault(); void load(1) }} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_auto]">
          <Field label="Buscar" value={q} onChange={setQ} placeholder="acción, entidad, IP…" />
          <Select
            label="Acción"
            value={action}
            onChange={setAction}
            options={[{ value: '', label: 'Todas' }, ...Object.entries(auditActionLabels).map(([value, label]) => ({ value, label }))]}
          />
          <Select
            label="Entidad"
            value={entityType}
            onChange={setEntityType}
            options={[
              { value: '', label: 'Todas' },
              { value: 'appointment', label: 'Citas' },
              { value: 'order', label: 'Pedidos' },
              { value: 'setting', label: 'Configuración' },
              { value: 'service', label: 'Servicios' },
              { value: 'barber', label: 'Barberos' },
              { value: 'product', label: 'Productos' },
              { value: 'gallery', label: 'Galería' },
              { value: 'reward', label: 'Premios' },
            ]}
          />
          <div className="flex items-end">
            <button type="submit" className="btn-brass w-full">Filtrar</button>
          </div>
        </form>
      </Card>

      <Card title={`Eventos (${meta.total})`} description="Los cambios más recientes aparecen primero.">
        {loading ? (
          <LoadingRows />
        ) : items.length === 0 ? (
          <EmptyState text="No hay eventos de auditoría para estos filtros." />
        ) : (
          <div className="space-y-2">
            {items.map((item) => {
              const open = expanded === item.id
              return (
                <div key={item.id} className="border border-bone/10">
                  <button
                    type="button"
                    onClick={() => setExpanded(open ? null : item.id)}
                    className="flex w-full flex-wrap items-center justify-between gap-3 p-3 text-left hover:bg-bone/[0.02]"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-brass">{auditActionLabels[item.action] ?? item.action}</span>
                        {item.entity_type && <Tag>{item.entity_type}{item.entity_id ? ` #${item.entity_id}` : ''}</Tag>}
                        {item.entity_label && <span className="text-xs text-bone/55">{item.entity_label}</span>}
                      </div>
                      <p className="mt-1 text-[11px] text-bone/40">
                        {item.user ? `${item.user.name} (${item.user.role})` : 'Sistema'} · {item.created_at ? formatDateTimeFull(item.created_at) : '—'}{item.ip ? ` · ${item.ip}` : ''}
                      </p>
                    </div>
                    <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-bone/35">{open ? 'Cerrar' : 'Detalle'}</span>
                  </button>
                  {open && (
                    <div className="grid gap-3 border-t border-bone/10 p-3 md:grid-cols-3">
                      <AuditJson title="Antes" value={item.before} />
                      <AuditJson title="Después" value={item.after} />
                      <AuditJson title="Meta" value={item.meta} />
                    </div>
                  )}
                </div>
              )
            })}
            <div className="flex items-center justify-between pt-2 text-xs text-bone/45">
              <span>Página {meta.current_page} de {meta.last_page}</span>
              <div className="flex gap-2">
                <button type="button" disabled={meta.current_page <= 1} onClick={() => void load(meta.current_page - 1)} className="btn-outline-light disabled:opacity-40">Anterior</button>
                <button type="button" disabled={meta.current_page >= meta.last_page} onClick={() => void load(meta.current_page + 1)} className="btn-outline-light disabled:opacity-40">Siguiente</button>
              </div>
            </div>
          </div>
        )}
      </Card>
    </div>
  )
}

export function AuditJson({ title, value }: { title: string; value: Record<string, unknown> | null }) {
  return (
    <div>
      <p className="mb-1 font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40">{title}</p>
      <pre className="max-h-64 overflow-auto border border-bone/10 bg-black/10 p-2 text-[10px] leading-relaxed text-bone/60 whitespace-pre-wrap break-words">{value ? JSON.stringify(value, null, 2) : '—'}</pre>
    </div>
  )
}
