// Admin · AuditTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import { AdjustmentsHorizontalIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import { EmptyState, LoadMore, LoadingRows, ScrollBox, SectionHeader, Select, Tag, usePagedList } from './ui'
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

const entityOptions = [
  { value: '', label: 'Todas' },
  { value: 'appointment', label: 'Citas' },
  { value: 'order', label: 'Pedidos' },
  { value: 'setting', label: 'Configuración' },
  { value: 'service', label: 'Servicios' },
  { value: 'barber', label: 'Barberos' },
  { value: 'product', label: 'Productos' },
  { value: 'gallery', label: 'Galería' },
  { value: 'reward', label: 'Premios' },
]

export function AuditTab() {
  const { toast } = useToast()
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [action, setAction] = useState('')
  const [entityType, setEntityType] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [expanded, setExpanded] = useState<number | null>(null)
  const [box, setBox] = useState<HTMLDivElement | null>(null)

  // Los filtros se aplican solos (antes había que tocar "Filtrar"); el texto, al dejar de escribir.
  useEffect(() => {
    const timer = window.setTimeout(() => setQ(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const fetchPage = useCallback(
    (page: number) => api.admin.auditLogs({ q: q || undefined, action: action || undefined, entity_type: entityType || undefined, page, per_page: 30 }),
    [q, action, entityType],
  )
  const list = usePagedList(fetchPage, (cause) => toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar la bitácora.', 'error'))
  const activeFilters = [action, entityType].filter(Boolean).length

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Bitácora de auditoría"
        description="Registro de cambios importantes realizados desde el panel: citas, pedidos, configuración, catálogo y premios. Lo más reciente primero."
      />

      <div className="flex gap-2">
        <label className="relative block flex-1">
          <span className="sr-only">Buscar en la bitácora</span>
          <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-bone/35" />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por acción, entidad o IP" className="field-light pl-9" />
        </label>
        <button
          type="button"
          onClick={() => setShowFilters((v) => !v)}
          aria-expanded={showFilters}
          className={`inline-flex shrink-0 items-center gap-2 border px-3 font-mono text-[9px] uppercase tracking-[0.12em] transition-colors ${showFilters || activeFilters ? 'border-brass/60 text-brass' : 'border-bone/20 text-bone/60 hover:border-bone/40'}`}
        >
          <AdjustmentsHorizontalIcon className="h-4 w-4" />
          <span className="hidden sm:inline">Filtros</span>
          {activeFilters > 0 && <span>{activeFilters}</span>}
        </button>
      </div>

      {showFilters && (
        <div className="grid gap-3 border border-bone/10 p-4 sm:grid-cols-2">
          <Select label="Acción" value={action} onChange={setAction} options={[{ value: '', label: 'Todas' }, ...Object.entries(auditActionLabels).map(([value, label]) => ({ value, label }))]} />
          <Select label="Entidad" value={entityType} onChange={setEntityType} options={entityOptions} />
          {activeFilters > 0 && (
            <button type="button" onClick={() => { setAction(''); setEntityType('') }} className="w-fit font-mono text-[9px] uppercase tracking-[0.12em] text-bone/45 hover:text-bone sm:col-span-2">
              Quitar filtros
            </button>
          )}
        </div>
      )}

      {list.loading ? (
        <LoadingRows />
      ) : list.items.length === 0 ? (
        <EmptyState text="No hay eventos de auditoría para estos filtros." />
      ) : (
        <ScrollBox ref={setBox} label="Eventos de la bitácora">
          <ul className="divide-y divide-bone/10">
            {list.items.map((item) => {
              const open = expanded === item.id
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => setExpanded(open ? null : item.id)}
                    aria-expanded={open}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-bone/[0.02]"
                  >
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-brass">{auditActionLabels[item.action] ?? item.action}</span>
                        {item.entity_type && <Tag>{item.entity_type}{item.entity_id ? ` #${item.entity_id}` : ''}</Tag>}
                        {item.entity_label && <span className="text-xs text-bone/55">{item.entity_label}</span>}
                      </span>
                      <span className="mt-1 block text-[11px] text-bone/40">
                        {item.user ? `${item.user.name} (${item.user.role})` : 'Sistema'} · {item.created_at ? formatDateTimeFull(item.created_at) : '—'}{item.ip ? ` · ${item.ip}` : ''}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[9px] uppercase tracking-[0.14em] text-bone/35">{open ? 'Cerrar' : 'Detalle'}</span>
                  </button>
                  {open && (
                    <div className="grid gap-3 border-t border-bone/10 px-4 py-3 md:grid-cols-3">
                      <AuditJson title="Antes" value={item.before} />
                      <AuditJson title="Después" value={item.after} />
                      <AuditJson title="Meta" value={item.meta} />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          <LoadMore hasMore={list.hasMore} loading={list.loadingMore} onLoad={() => void list.loadMore()} root={box} total={list.total} shown={list.items.length} />
        </ScrollBox>
      )}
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
