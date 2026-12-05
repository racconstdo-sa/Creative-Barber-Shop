// Admin · UsersTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import { ChevronRightIcon, ExclamationTriangleIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import type { AdminBarber, AdminPermissionsPayload, AdminUser } from '../../types'
import { EmptyState, LoadMore, LoadingRows, Modal, ScrollBox, SectionHeader, SubTabs, usePagedList, useRememberedTab } from './ui'
import { formatPhone } from '../../lib/phone'
import type { SearchFocus } from './AdminSearch'

export const roleLabels: Record<string, string> = { client: 'Cliente', barber: 'Barbero', receptionist: 'Recepción', admin: 'Admin' }

const editableRoles = ['admin', 'receptionist', 'barber', 'client'] as const
type Role = (typeof editableRoles)[number]

// Filtro de la lista: "Equipo" junta todo lo que no es cliente.
const roleFilters = [
  { key: 'all', label: 'Todos' },
  { key: 'staff', label: 'Equipo' },
  { key: 'admin', label: 'Admin' },
  { key: 'receptionist', label: 'Recepción' },
  { key: 'barber', label: 'Barbero' },
  { key: 'client', label: 'Cliente' },
] as const
type RoleFilter = (typeof roleFilters)[number]['key']

const userSections = [
  { key: 'list', label: 'Usuarios' },
  { key: 'roles', label: 'Permisos por rol' },
] as const
type UserSection = (typeof userSections)[number]['key']
const userSectionKeys = userSections.map((t) => t.key)

type Override = 'inherit' | 'allow' | 'deny'

const permissionsSummary = (u: AdminUser) =>
  u.permissions.includes('*') ? 'Acceso total' : u.permissions.length === 0 ? 'Sin permisos de panel' : `${u.permissions.length} ${u.permissions.length === 1 ? 'permiso' : 'permisos'}`

const sameSet = (a: string[] = [], b: string[] = []) => a.length === b.length && a.every((x) => b.includes(x))

export function UsersTab({ focus }: { focus?: SearchFocus | null } = {}) {
  const { toast } = useToast()
  const [section, setSection] = useRememberedTab<UserSection>('users', userSectionKeys)
  const [permConfig, setPermConfig] = useState<AdminPermissionsPayload | null>(null)
  const [barbers, setBarbers] = useState<AdminBarber[]>([])

  // Desde el buscador global llega el correo del usuario (o el texto de "Ver todos").
  const [search, setSearch] = useState(focus?.q ?? '')
  const [q, setQ] = useState(focus?.q ?? '')
  const [role, setRole] = useState<RoleFilter>('all')
  const [summary, setSummary] = useState<Record<string, number>>({})
  const [selected, setSelected] = useState<AdminUser | null>(null)
  const [openId, setOpenId] = useState<number | null>(focus?.id ?? null)
  const [box, setBox] = useState<HTMLDivElement | null>(null)

  const loadPermissions = useCallback(async () => {
    try {
      setPermConfig(await api.admin.permissions())
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar los permisos.', 'error')
    }
  }, [toast])

  useEffect(() => {
    void loadPermissions()
    // El listado de barberos requiere catalog.manage; sin ese permiso solo se muestra el vínculo actual.
    api.admin.barbers().then((res) => setBarbers(res.data)).catch(() => setBarbers([]))
  }, [loadPermissions])

  useEffect(() => {
    const timer = window.setTimeout(() => setQ(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const fetchPage = useCallback(
    (page: number) => api.admin.users({ q, role: role === 'all' ? undefined : role, page, per_page: 30 }),
    [q, role],
  )
  const list = usePagedList(fetchPage, (cause) => toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar los usuarios.', 'error'))

  useEffect(() => {
    if (list.last) setSummary(list.last.summary)
  }, [list.last])

  useEffect(() => {
    if (!focus) return
    setSection('list')
    setRole('all')
    setSearch(focus.q ?? '')
    setQ(focus.q ?? '')
    setOpenId(focus.id ?? null)
    // Solo reacciona a un foco nuevo (setSection cambia de identidad en cada render).
  }, [focus])
  useEffect(() => {
    if (!openId || list.loading) return
    const found = list.items.find((u) => u.id === openId)
    if (found) setSelected(found)
    setOpenId(null)
  }, [openId, list.loading, list.items])

  const replaceUser = (before: AdminUser, updated: AdminUser) => {
    list.setItems((items) => items.map((u) => (u.id === updated.id ? updated : u)))
    setSelected((current) => (current?.id === updated.id ? updated : current))
    if (before.role !== updated.role) {
      const staffDelta = (r: string) => (r === 'client' ? 0 : 1)
      setSummary((s) => ({
        ...s,
        [before.role]: Math.max(0, (s[before.role] ?? 0) - 1),
        [updated.role]: (s[updated.role] ?? 0) + 1,
        staff: (s.staff ?? 0) - staffDelta(before.role) + staffDelta(updated.role),
      }))
    }
  }

  return (
    <div className="space-y-5">
      <SectionHeader title="Usuarios y permisos" description="Roles con permisos base y ajustes por usuario (permitir, denegar o heredar del rol)." />

      <SubTabs
        label="Secciones de usuarios"
        value={section}
        onChange={setSection}
        tabs={userSections.map((t) => ({ key: t.key, label: t.label, count: t.key === 'list' ? summary.all : undefined }))}
      />

      {section === 'list' && (
        <>
          <label className="relative block">
            <span className="sr-only">Buscar usuario</span>
            <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-bone/35" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nombre, correo o teléfono" className="field-light pl-9" />
          </label>

          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1" role="group" aria-label="Filtrar por rol">
            {roleFilters.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={role === f.key}
                onClick={() => setRole(f.key)}
                className={`shrink-0 border px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] transition-colors ${
                  role === f.key ? 'border-brass bg-brass/10 text-brass' : 'border-bone/15 text-bone/50 hover:border-bone/40 hover:text-bone'
                }`}
              >
                {f.label} <span className="opacity-60">{summary[f.key] ?? 0}</span>
              </button>
            ))}
          </div>

          {list.loading ? (
            <LoadingRows />
          ) : list.items.length === 0 ? (
            <EmptyState text={q ? `No hay usuarios con «${q}» en este filtro.` : 'No hay usuarios en este filtro.'} />
          ) : (
            <ScrollBox ref={setBox} label="Lista de usuarios">
              <ul className="divide-y divide-bone/10">
                {list.items.map((u) => (
                  <li key={u.id}>
                    <button type="button" onClick={() => setSelected(u)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-bone/[0.03]">
                      <span className="grid min-w-0 flex-1 gap-x-4 gap-y-0.5 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] sm:items-center">
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{u.name}</span>
                          <span className="block truncate text-xs text-bone/50">{u.email}{u.phone ? ` · ${formatPhone(u.phone)}` : ''}</span>
                        </span>
                        <span className="flex items-center gap-1.5 text-[11px] text-bone/45">
                          {u.role === 'barber' && !u.barber_id && <ExclamationTriangleIcon className="h-3.5 w-3.5 shrink-0 text-amber-200/80" aria-label="Sin barbero vinculado" />}
                          {permissionsSummary(u)}
                          {(u.overrides?.length ?? 0) > 0 && <span className="text-brass/80">· {u.overrides?.length} ajuste(s)</span>}
                        </span>
                        <span className="w-fit border border-bone/20 px-2 py-0.5 font-mono text-[8px] uppercase tracking-[0.12em] text-bone/55">{roleLabels[u.role] ?? u.role}</span>
                      </span>
                      <ChevronRightIcon className="h-4 w-4 shrink-0 text-bone/25" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
              <LoadMore hasMore={list.hasMore} loading={list.loadingMore} onLoad={() => void list.loadMore()} root={box} total={list.total} shown={list.items.length} />
            </ScrollBox>
          )}
        </>
      )}

      {section === 'roles' && (permConfig ? <RolePermissionsPanel config={permConfig} onSaved={loadPermissions} /> : <LoadingRows />)}

      {selected && permConfig && (
        <UserModal user={selected} permissions={permConfig.all} barbers={barbers} onClose={() => setSelected(null)} onUpdated={replaceUser} />
      )}
    </div>
  )
}

/** Permisos base de cada rol, de a un rol por vez. */
function RolePermissionsPanel({ config, onSaved }: { config: AdminPermissionsPayload; onSaved: () => Promise<void> }) {
  const { toast } = useToast()
  const [role, setRole] = useState<Role>('receptionist')
  const [drafts, setDrafts] = useState<Record<string, string[]>>(config.roles)
  const [saving, setSaving] = useState(false)

  useEffect(() => setDrafts(config.roles), [config])

  const selected = drafts[role] ?? []
  const dirty = (r: string) => !sameSet(drafts[r], config.roles[r])
  const toggle = (perm: string, checked: boolean) =>
    setDrafts((prev) => {
      const cur = new Set(prev[role] ?? [])
      if (checked) cur.add(perm)
      else cur.delete(perm)
      return { ...prev, [role]: Array.from(cur) }
    })

  const save = async () => {
    setSaving(true)
    try {
      await api.admin.updateRolePermissions({ role, permissions: drafts[role] ?? [] })
      toast('Permisos del rol actualizados.')
      await onSaved()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar permisos del rol.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="border border-bone/15 bg-white/[0.02]">
      <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-bone/15 p-2" role="group" aria-label="Rol">
        {editableRoles.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={role === r}
            onClick={() => setRole(r)}
            className={`flex shrink-0 items-center gap-2 px-3 py-2 font-mono text-[9px] uppercase tracking-[0.12em] transition-colors ${role === r ? 'bg-brass text-ink' : 'text-bone/50 hover:text-bone'}`}
          >
            {roleLabels[r]}
            {dirty(r) && <span className={`h-1.5 w-1.5 rounded-full ${role === r ? 'bg-ink' : 'bg-brass'}`} aria-label="con cambios sin guardar" />}
          </button>
        ))}
      </div>

      <div className="p-4 sm:p-5">
        {role === 'admin' && <p className="mb-3 text-xs text-bone/45">Admin debe conservar el acceso total (*).</p>}
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {[...Object.entries(config.all), ['*', 'Acceso total (*)'] as [string, string]].map(([perm, label]) => {
            const all = selected.includes('*')
            const active = all || selected.includes(perm)
            return (
              <label key={perm} className={`flex items-center gap-2 border px-3 py-2 text-xs ${active ? 'border-brass/50 text-bone' : 'border-bone/15 text-bone/45'}`}>
                <input
                  type="checkbox"
                  className="accent-brass"
                  checked={perm === '*' ? all : active}
                  disabled={perm !== '*' && all}
                  onChange={(e) => (perm === '*' ? setDrafts((prev) => ({ ...prev, [role]: e.target.checked ? ['*'] : [] })) : toggle(perm, e.target.checked))}
                />
                <span>{label}</span>
              </label>
            )
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" disabled={saving || !dirty(role)} onClick={() => void save()} className="btn-brass disabled:opacity-40">
            {saving ? 'Guardando…' : `Guardar ${roleLabels[role]}`}
          </button>
          {dirty(role) && (
            <button type="button" onClick={() => setDrafts((prev) => ({ ...prev, [role]: config.roles[role] ?? [] }))} className="btn-outline-light">
              Descartar
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/** Rol, barbero vinculado y ajustes de permisos de un usuario. */
function UserModal({ user: u, permissions, barbers, onClose, onUpdated }: { user: AdminUser; permissions: Record<string, string>; barbers: AdminBarber[]; onClose: () => void; onUpdated: (before: AdminUser, updated: AdminUser) => void }) {
  const { toast } = useToast()
  const { user: me } = useAuth()
  const [busy, setBusy] = useState(false)
  const initialOverrides = () => {
    const draft: Record<string, Override> = {}
    for (const p of Object.keys(permissions)) draft[p] = 'inherit'
    for (const ov of u.overrides ?? []) draft[ov.permission] = ov.allowed ? 'allow' : 'deny'
    return draft
  }
  const [overrides, setOverrides] = useState<Record<string, Override>>(initialOverrides)
  // Al guardar, el usuario vuelve actualizado y el borrador se rearma desde ahí.
  useEffect(() => setOverrides(initialOverrides()), [u])

  const run = async (action: () => Promise<{ message: string; user: AdminUser }>, fallback: string) => {
    setBusy(true)
    try {
      const res = await action()
      toast(res.message)
      onUpdated(u, res.user)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : fallback, 'error')
    } finally {
      setBusy(false)
    }
  }

  const overridesDirty = Object.entries(overrides).some(([perm, v]) => {
    const current = u.overrides?.find((o) => o.permission === perm)
    return v !== (current ? (current.allowed ? 'allow' : 'deny') : 'inherit')
  })
  const saveOverrides = () =>
    run(
      () => api.admin.updateUserOverrides(u.id, Object.entries(overrides).filter(([, v]) => v !== 'inherit').map(([permission, v]) => ({ permission, allowed: v === 'allow' }))),
      'No pudimos guardar los ajustes.',
    )

  const footer = (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" disabled={busy || !overridesDirty} onClick={() => void saveOverrides()} className="btn-brass disabled:opacity-40">
        Guardar ajustes
      </button>
      {overridesDirty && (
        <button type="button" onClick={() => setOverrides(initialOverrides())} className="btn-outline-light">
          Descartar
        </button>
      )}
    </div>
  )

  return (
    <Modal title={u.name} subtitle={`ID ${u.id} · ${roleLabels[u.role] ?? u.role}`} onClose={onClose} footer={footer}>
      <p className="text-sm text-bone/60">{u.email}{u.phone ? ` · ${formatPhone(u.phone)}` : ''}</p>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Rol</span>
          <select
            value={u.role}
            disabled={busy || me?.id === u.id}
            onChange={(e) => void run(() => api.admin.updateUser(u.id, { role: e.target.value }), 'No pudimos actualizar el rol.')}
            className="field-light py-2 text-sm"
          >
            {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          {me?.id === u.id && <span className="mt-1 block text-[10px] text-bone/35">No podés cambiar tu propio rol.</span>}
        </label>

        {(u.role === 'barber' || u.barber_id) && (
          <label className="block">
            <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Barbero vinculado</span>
            {barbers.length > 0 ? (
              <select
                value={u.barber_id ? String(u.barber_id) : ''}
                disabled={busy}
                onChange={(e) => void run(() => api.admin.updateUserBarber(u.id, e.target.value ? Number(e.target.value) : null), 'No pudimos vincular el barbero.')}
                className="field-light py-2 text-sm"
                aria-label="Barbero vinculado"
              >
                <option value="">Sin barbero vinculado</option>
                {barbers.map((b) => <option key={b.id} value={b.id}>{b.name}{b.is_active ? '' : ' (oculto)'}</option>)}
              </select>
            ) : (
              <span className="block text-[11px] text-bone/45">{u.barber_name ? `Barbero: ${u.barber_name}` : 'Cargá barberos en Equipo para vincular'}</span>
            )}
          </label>
        )}
      </div>

      {u.role === 'barber' && !u.barber_id && (
        <p className="mt-3 flex items-center gap-2 text-[11px] text-amber-200/80">
          <ExclamationTriangleIcon className="h-3.5 w-3.5" /> Sin barbero vinculado: en /panel no ve ninguna agenda.
        </p>
      )}

      <div className="mt-6">
        <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Permisos efectivos</p>
        <p className="mt-1 text-xs text-bone/60">{u.permissions.includes('*') ? 'Acceso total' : u.permissions.map((p) => permissions[p] ?? p).join(', ') || 'Sin permisos de panel'}</p>
      </div>

      <div className="mt-6">
        <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Ajustes por usuario</p>
        <p className="mt-1 text-[11px] text-bone/35">«Heredar» usa lo que tenga su rol.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {Object.entries(permissions).map(([perm, label]) => (
            <label key={perm} className={`flex items-center justify-between gap-2 border px-3 py-2 text-[11px] ${overrides[perm] && overrides[perm] !== 'inherit' ? 'border-brass/40' : 'border-bone/10'}`}>
              <span className="text-bone/65">{label}</span>
              <select
                value={overrides[perm] ?? 'inherit'}
                onChange={(e) => setOverrides((p) => ({ ...p, [perm]: e.target.value as Override }))}
                className="bg-transparent text-[10px] text-bone/70 [color-scheme:dark]"
                aria-label={`Ajuste de ${label}`}
              >
                <option value="inherit">Heredar</option>
                <option value="allow">Permitir</option>
                <option value="deny">Denegar</option>
              </select>
            </label>
          ))}
        </div>
      </div>
    </Modal>
  )
}

/* ------------------------------------------------------------------ */
/* Reportes / Caja                                                     */
/* ------------------------------------------------------------------ */
