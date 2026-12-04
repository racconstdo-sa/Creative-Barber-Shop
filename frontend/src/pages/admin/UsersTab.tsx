// Admin · UsersTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import type { AdminBarber, AdminPermissionsPayload, AdminUser } from '../../types'
import { Card, EmptyState, Field, LoadingRows, SectionHeader } from './ui'
import { formatPhone } from '../../lib/phone'
import type { SearchFocus } from './AdminSearch'

export const roleLabels: Record<string, string> = { client: 'Cliente', barber: 'Barbero', receptionist: 'Recepción', admin: 'Admin' }

export function UsersTab({ focus }: { focus?: SearchFocus | null } = {}) {
  const { toast } = useToast()
  const { user: me } = useAuth()
  const [items, setItems] = useState<AdminUser[]>([])
  const [loading, setLoading] = useState(true)
  // Desde el buscador global llega el correo del usuario (o el texto de "Ver todos").
  const [q, setQ] = useState(focus?.q ?? '')
  const [busy, setBusy] = useState<number | null>(null)
  const [permConfig, setPermConfig] = useState<AdminPermissionsPayload | null>(null)
  const [roleDrafts, setRoleDrafts] = useState<Record<string, string[]>>({})
  const [editingUser, setEditingUser] = useState<number | null>(null)
  const [overrideDraft, setOverrideDraft] = useState<Record<string, 'inherit' | 'allow' | 'deny'>>({})
  const [barbers, setBarbers] = useState<AdminBarber[]>([])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [usersRes, permsRes] = await Promise.all([api.admin.users({ q: q || undefined }), api.admin.permissions()])
      setItems(usersRes.data)
      // El listado de barberos requiere catalog.manage; sin ese permiso solo se
      // muestra el vínculo actual.
      api.admin.barbers().then((res) => setBarbers(res.data)).catch(() => setBarbers([]))
      setPermConfig(permsRes)
      setRoleDrafts(permsRes.roles)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar usuarios/permisos.', 'error')
    } finally {
      setLoading(false)
    }
  }, [q, toast])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (focus?.q !== undefined) setQ(focus.q)
  }, [focus])

  const changeRole = async (u: AdminUser, role: string) => {
    setBusy(u.id)
    try {
      const res = await api.admin.updateUser(u.id, { role })
      toast(res.message)
      setItems((prev) => prev.map((x) => x.id === u.id ? res.user : x))
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos actualizar el rol.', 'error')
    } finally { setBusy(null) }
  }

  const linkBarber = async (u: AdminUser, value: string) => {
    setBusy(u.id)
    try {
      const res = await api.admin.updateUserBarber(u.id, value ? Number(value) : null)
      toast(res.message)
      setItems((prev) => prev.map((x) => x.id === u.id ? res.user : x))
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos vincular el barbero.', 'error')
    } finally { setBusy(null) }
  }

  const saveRolePerms = async (role: string) => {
    setBusy(-1)
    try {
      const perms = roleDrafts[role] ?? []
      await api.admin.updateRolePermissions({ role, permissions: perms })
      toast('Permisos del rol actualizados.')
      await load()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar permisos del rol.', 'error')
    } finally { setBusy(null) }
  }

  const openOverrides = (u: AdminUser) => {
    setEditingUser(u.id)
    const draft: Record<string, 'inherit' | 'allow' | 'deny'> = {}
    for (const p of Object.keys(permConfig?.all ?? {})) draft[p] = 'inherit'
    for (const ov of u.overrides ?? []) draft[ov.permission] = ov.allowed ? 'allow' : 'deny'
    setOverrideDraft(draft)
  }

  const saveOverrides = async (u: AdminUser) => {
    setBusy(u.id)
    try {
      const overrides = Object.entries(overrideDraft)
        .filter(([, v]) => v !== 'inherit')
        .map(([permission, v]) => ({ permission, allowed: v === 'allow' }))
      const res = await api.admin.updateUserOverrides(u.id, overrides)
      toast(res.message)
      setItems((prev) => prev.map((x) => x.id === u.id ? res.user : x))
      setEditingUser(null)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar overrides.', 'error')
    } finally { setBusy(null) }
  }

  const allPerms = Object.entries(permConfig?.all ?? {})

  return (
    <div className="space-y-5">
      <SectionHeader title="Usuarios y permisos" description="Roles con permisos base en DB y overrides por usuario (permitir/denegar/heredar)." />

      <Card title="Permisos por rol" description="Admin debe conservar acceso total (*).">
        <div className="space-y-4">
          {(['admin','receptionist','barber','client'] as const).map((role) => {
            const selected = roleDrafts[role] ?? []
            return (
              <div key={role} className="border border-bone/10 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-bone/60">{roleLabels[role]}</p>
                  <button type="button" disabled={busy === -1} onClick={() => void saveRolePerms(role)} className="btn-outline-light text-[10px] disabled:opacity-40">Guardar rol</button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {allPerms.map(([perm, label]) => {
                    const active = selected.includes('*') || selected.includes(perm)
                    return (
                      <label key={perm} className={`inline-flex items-center gap-2 border px-2 py-1 text-[10px] ${active ? 'border-brass/50 text-bone' : 'border-bone/15 text-bone/45'}`}>
                        <input type="checkbox" checked={active} disabled={role === 'admin' && perm !== '*' ? selected.includes('*') : false} onChange={(e) => {
                          setRoleDrafts((prev) => {
                            const cur = new Set(prev[role] ?? [])
                            if (perm === '*') { e.target.checked ? cur.add('*') : cur.delete('*'); }
                            else { e.target.checked ? cur.add(perm) : cur.delete(perm); }
                            return { ...prev, [role]: Array.from(cur) }
                          })
                        }} />
                        <span>{label}</span>
                      </label>
                    )
                  })}
                  <label className={`inline-flex items-center gap-2 border px-2 py-1 text-[10px] ${selected.includes('*') ? 'border-brass/50 text-bone' : 'border-bone/15 text-bone/45'}`}>
                    <input type="checkbox" checked={selected.includes('*')} onChange={(e) => setRoleDrafts((prev) => ({ ...prev, [role]: e.target.checked ? ['*'] : (prev[role] ?? []).filter((x) => x !== '*') }))} />
                    <span>Acceso total (*)</span>
                  </label>
                </div>
              </div>
            )
          })}
        </div>
      </Card>

      <Card title="Usuarios" description="Buscá y ajusta rol u overrides por usuario.">
        <form onSubmit={(e) => { e.preventDefault(); void load() }} className="mb-4 flex gap-3">
          <div className="flex-1"><Field label="Buscar" value={q} onChange={setQ} placeholder="Nombre, correo o teléfono" /></div>
          <div className="flex items-end"><button type="submit" className="btn-brass">Buscar</button></div>
        </form>
        {loading ? <LoadingRows /> : items.length === 0 ? <EmptyState text="No hay usuarios para ese filtro." /> : (
          <div className="space-y-3">
            {items.map((u) => (
              <div key={u.id} className="border border-bone/10 p-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{u.name} <span className="font-mono text-[10px] text-bone/35">ID {u.id}</span></p>
                    <p className="text-xs text-bone/55">{u.email}{u.phone ? ` · ${formatPhone(u.phone)}` : ''}</p>
                    <p className="mt-1 text-[11px] text-bone/45">{u.permissions.includes('*') ? 'Acceso total' : u.permissions.join(', ') || 'Sin permisos de panel'}</p>
                    {u.role === 'barber' && !u.barber_id && (
                      <p className="mt-1 text-[11px] text-amber-200/80">Sin barbero vinculado: en /panel no ve ninguna agenda.</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select value={u.role} disabled={busy === u.id || me?.id === u.id} onChange={(e) => void changeRole(u, e.target.value)} className="field-light max-w-[170px] py-1.5 text-xs">
                      {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                    {(u.role === 'barber' || u.barber_id) && (
                      barbers.length > 0 ? (
                        <select
                          value={u.barber_id ? String(u.barber_id) : ''}
                          disabled={busy === u.id}
                          onChange={(e) => void linkBarber(u, e.target.value)}
                          className="field-light max-w-[190px] py-1.5 text-xs"
                          aria-label="Barbero vinculado"
                        >
                          <option value="">Sin barbero vinculado</option>
                          {barbers.map((b) => <option key={b.id} value={b.id}>{b.name}{b.is_active ? '' : ' (oculto)'}</option>)}
                        </select>
                      ) : (
                        <span className="text-[11px] text-bone/45">{u.barber_name ? `Barbero: ${u.barber_name}` : 'Cargá barberos en Equipo para vincular'}</span>
                      )
                    )}
                    <button type="button" onClick={() => editingUser === u.id ? setEditingUser(null) : openOverrides(u)} className="btn-outline-light text-[10px]">{editingUser === u.id ? 'Cerrar' : 'Overrides'}</button>
                  </div>
                </div>
                {editingUser === u.id && (
                  <div className="mt-3 border-t border-bone/10 pt-3">
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {allPerms.map(([perm, label]) => (
                        <label key={perm} className="flex items-center justify-between gap-2 border border-bone/10 px-2 py-1.5 text-[11px]">
                          <span className="text-bone/65">{label}</span>
                          <select value={overrideDraft[perm] ?? 'inherit'} onChange={(e) => setOverrideDraft((p) => ({ ...p, [perm]: e.target.value as 'inherit' | 'allow' | 'deny' }))} className="bg-transparent text-[10px] text-bone/70">
                            <option value="inherit">Heredar</option>
                            <option value="allow">Permitir</option>
                            <option value="deny">Denegar</option>
                          </select>
                        </label>
                      ))}
                    </div>
                    <div className="mt-3 flex justify-end"><button type="button" disabled={busy === u.id} onClick={() => void saveOverrides(u)} className="btn-brass disabled:opacity-40">Guardar overrides</button></div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Reportes / Caja                                                     */
/* ------------------------------------------------------------------ */
