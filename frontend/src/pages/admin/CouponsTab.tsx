// Admin · CouponsTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { PlusIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import { formatMoney } from '../../lib/format'
import type { AdminCoupon } from '../../types'
import { EmptyState, Field, LoadingRows, SectionHeader, Select, Toggle } from './ui'

export function CouponsTab() {
  const { toast } = useToast()
  const [items, setItems] = useState<AdminCoupon[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<AdminCoupon | null>(null)
  const [creating, setCreating] = useState(false)
  const [draft, setDraft] = useState({ code: '', name: '', type: 'percent', value: '10', min_total_cents: '0', max_uses: '', starts_at: '', ends_at: '', is_active: true })
  const load = useCallback(async () => {
    setLoading(true)
    try { setItems((await api.admin.coupons()).data) } catch (cause) { toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar cupones.', 'error') } finally { setLoading(false) }
  }, [toast])
  useEffect(() => { void load() }, [load])
  const openNew = () => { setEditing(null); setDraft({ code: '', name: '', type: 'percent', value: '10', min_total_cents: '0', max_uses: '', starts_at: '', ends_at: '', is_active: true }); setCreating(true) }
  const openEdit = (c: AdminCoupon) => { setEditing(c); setDraft({ code: c.code, name: c.name, type: c.type, value: String(c.value), min_total_cents: String(c.min_total_cents), max_uses: c.max_uses ? String(c.max_uses) : '', starts_at: c.starts_at ? c.starts_at.slice(0,16) : '', ends_at: c.ends_at ? c.ends_at.slice(0,16) : '', is_active: c.is_active }); setCreating(true) }
  const save = async (e: FormEvent) => {
    e.preventDefault()
    try {
      const payload = { code: draft.code.toUpperCase().trim(), name: draft.name, type: draft.type, value: Number(draft.value), min_total_cents: Number(draft.min_total_cents||0), max_uses: draft.max_uses ? Number(draft.max_uses) : null, starts_at: draft.starts_at || null, ends_at: draft.ends_at || null, is_active: draft.is_active }
      if (editing) await api.admin.updateCoupon(editing.id, payload as any)
      else await api.admin.createCoupon(payload as any)
      toast(editing ? 'Cupón actualizado.' : 'Cupón creado.')
      setCreating(false); setEditing(null); await load()
    } catch (cause) { toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar el cupón.', 'error') }
  }
  const remove = async (c: AdminCoupon) => { try { await api.admin.deleteCoupon(c.id); toast('Cupón desactivado.', 'info'); await load() } catch (cause) { toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos desactivar.', 'error') } }
  return (
    <div className="space-y-5">
      <SectionHeader title="Cupones y promos" description="Códigos de descuento para pedidos en tienda." action={<button type="button" onClick={openNew} className="btn-brass"><PlusIcon className="h-3.5 w-3.5" />Nuevo cupón</button>} />
      {creating && (
        <form onSubmit={save} className="border border-brass/40 bg-white/[0.04] p-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Código" value={draft.code} onChange={(v)=>setDraft(d=>({...d,code:v.toUpperCase()}))} required />
            <Field label="Nombre" value={draft.name} onChange={(v)=>setDraft(d=>({...d,name:v}))} required />
            <Select label="Tipo" value={draft.type} onChange={(v)=>setDraft(d=>({...d,type:v}))} options={[{value:'percent',label:'Porcentaje'},{value:'fixed',label:'Monto fijo (centavos Q)'}]} />
            <Field label="Valor" type="number" value={draft.value} onChange={(v)=>setDraft(d=>({...d,value:v}))} required />
            <Field label="Mínimo (centavos)" type="number" value={draft.min_total_cents} onChange={(v)=>setDraft(d=>({...d,min_total_cents:v}))} />
            <Field label="Usos máx." type="number" value={draft.max_uses} onChange={(v)=>setDraft(d=>({...d,max_uses:v}))} />
            <Field label="Inicia" type="datetime-local" value={draft.starts_at} onChange={(v)=>setDraft(d=>({...d,starts_at:v}))} />
            <Field label="Vence" type="datetime-local" value={draft.ends_at} onChange={(v)=>setDraft(d=>({...d,ends_at:v}))} />
          </div>
          <Toggle label="Activo" checked={draft.is_active} onChange={(v)=>setDraft(d=>({...d,is_active:v}))} />
          <div className="flex gap-2"><button type="submit" className="btn-brass">Guardar</button><button type="button" onClick={()=>{setCreating(false);setEditing(null)}} className="btn-outline-light">Cancelar</button></div>
        </form>
      )}
      {loading ? <LoadingRows /> : items.length === 0 ? <EmptyState text="No hay cupones." /> : (
        <div className="divide-y divide-bone/10 border-y border-bone/10">
          {items.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div>
                <p className="font-medium">{c.code} <span className="text-bone/45">· {c.name}</span></p>
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-bone/40">
                  {c.type === 'percent' ? `${c.value}%` : formatMoney(c.value)} · usos {c.used_count}{c.max_uses ? `/${c.max_uses}` : ''} · mín {formatMoney(c.min_total_cents)} {!c.is_active ? '· inactivo' : ''}
                </p>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={()=>openEdit(c)} className="border border-bone/20 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/60">Editar</button>
                <button type="button" onClick={()=>void remove(c)} className="border border-red-500/30 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-red-200/70">Desactivar</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
