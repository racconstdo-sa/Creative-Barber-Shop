// Admin · Paquetes y tarjetas de regalo: definir paquetes, venderlos a clientes y emitir tarjetas.
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { MagnifyingGlassIcon, PlusIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import { cashMethodLabels, formatDate, formatMoney } from '../../lib/format'
import type { AdminPackage, AdminService, CashMethod, CustomerPackageInfo, GiftCardInfo } from '../../types'
import { EmptyState, Field, LoadingRows, Modal, ScrollBox, SectionHeader, Select, SubTabs, Tag, TextArea, useRememberedTab } from './ui'

const toCents = (value: string) => Math.max(0, Math.round((Number(value.replace(',', '.')) || 0) * 100))
const methodOptions = Object.entries(cashMethodLabels).map(([value, label]) => ({ value, label }))

type SoldPackage = CustomerPackageInfo & { client: { id: number; name: string; email: string } | null; price_paid_cents: number }

const prepaidSections = [
  { key: 'sold', label: 'Paquetes vendidos' },
  { key: 'cards', label: 'Tarjetas de regalo' },
  { key: 'catalog', label: 'Paquetes que ofrecés' },
] as const
type PrepaidSection = (typeof prepaidSections)[number]['key']
const prepaidSectionKeys = prepaidSections.map((t) => t.key)

const sectionNote = 'text-xs text-bone/45'

/** Buscador de una lista que ya está cargada completa (filtra en el navegador). */
function ListSearch({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="relative block flex-1">
      <span className="sr-only">{placeholder}</span>
      <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-bone/35" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="field-light pl-9" />
    </label>
  )
}

const matches = (needle: string, ...values: (string | null | undefined)[]) =>
  !needle || values.some((v) => (v ?? '').toLowerCase().includes(needle))

export function PrepaidTab() {
  const { toast } = useToast()
  const [packages, setPackages] = useState<AdminPackage[]>([])
  const [canEdit, setCanEdit] = useState(false)
  const [services, setServices] = useState<AdminService[]>([])
  const [sold, setSold] = useState<SoldPackage[]>([])
  const [cards, setCards] = useState<GiftCardInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [section, setSection] = useRememberedTab<PrepaidSection>('prepaid', prepaidSectionKeys)
  const [modal, setModal] = useState<'sell-package' | 'sell-card' | AdminPackage | 'new-package' | null>(null)
  const [searchSold, setSearchSold] = useState('')
  const [searchCards, setSearchCards] = useState('')

  const load = useCallback(async () => {
    try {
      // Definir paquetes requiere catalog.manage; venderlos, cash.manage.
      try {
        setPackages((await api.admin.packages()).data)
        setCanEdit(true)
        api.admin.services().then((r) => setServices(r.data)).catch(() => setServices([]))
      } catch {
        setPackages((await api.admin.packagesForSale()).data)
        setCanEdit(false)
      }
      setSold((await api.admin.customerPackages()).data)
      setCards((await api.admin.giftCards()).data)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar paquetes y tarjetas.', 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    void load()
  }, [load])

  const available = prepaidSections.filter((t) => t.key !== 'catalog' || canEdit)
  const active = available.some((t) => t.key === section) ? section : 'sold'
  const soldNeedle = searchSold.trim().toLowerCase()
  const cardsNeedle = searchCards.trim().toLowerCase()
  const soldVisible = sold.filter((p) => matches(soldNeedle, p.client?.name, p.client?.email, p.name, p.code))
  const cardsVisible = cards.filter((c) => matches(cardsNeedle, c.code, c.recipient_name, c.purchaser_name))
  const counts: Record<PrepaidSection, number> = { sold: sold.length, cards: cards.length, catalog: packages.length }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Paquetes y regalos"
        description="Paquetes prepagos (p. ej. 4 cortes) y tarjetas de regalo. La venta entra a la caja del día; cuando el cliente los usa, se cobran con «Paquete» o «Tarjeta de regalo» y no vuelven a sumar."
      />

      <SubTabs label="Secciones de paquetes y regalos" value={active} onChange={setSection} tabs={available.map((t) => ({ key: t.key, label: t.label, count: loading ? undefined : counts[t.key] }))} />

      {loading ? <LoadingRows /> : active === 'sold' ? (
        <>
          <div className="flex flex-wrap gap-2">
            <ListSearch value={searchSold} onChange={setSearchSold} placeholder="Buscar por cliente, paquete o código" />
            <button type="button" onClick={() => setModal('sell-package')} className="btn-brass shrink-0"><PlusIcon className="h-3.5 w-3.5" />Vender paquete</button>
          </div>
          {sold.length === 0 ? <EmptyState text="Todavía no se vendieron paquetes." /> : soldVisible.length === 0 ? <EmptyState text="No hay paquetes con esa búsqueda." /> : (
            <ScrollBox label="Paquetes vendidos">
              <ul className="divide-y divide-bone/10">
                {soldVisible.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                    <span className="min-w-0">
                      <span className="block font-medium">{p.client?.name ?? '—'}</span>
                      <span className="block font-mono text-[10px] uppercase tracking-[0.12em] text-bone/40">{p.name} · {p.code}</span>
                    </span>
                    <span className="flex items-center gap-2 font-mono text-[11px]">
                      {p.remaining}/{p.sessions_total} sesiones {p.expires_at ? `· vence ${formatDate(p.expires_at)}` : ''}
                      {!p.usable && <Tag>agotado/vencido</Tag>}
                    </span>
                  </li>
                ))}
              </ul>
            </ScrollBox>
          )}
        </>
      ) : active === 'cards' ? (
        <>
          <div className="flex flex-wrap gap-2">
            <ListSearch value={searchCards} onChange={setSearchCards} placeholder="Buscar por código o nombre" />
            <button type="button" onClick={() => setModal('sell-card')} className="btn-brass shrink-0"><PlusIcon className="h-3.5 w-3.5" />Vender tarjeta</button>
          </div>
          {cards.length === 0 ? <EmptyState text="Todavía no hay tarjetas de regalo." /> : cardsVisible.length === 0 ? <EmptyState text="No hay tarjetas con esa búsqueda." /> : (
            <ScrollBox label="Tarjetas de regalo emitidas">
              <ul className="divide-y divide-bone/10">
                {cardsVisible.map((c) => (
                  <li key={c.code} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                    <span className="min-w-0">
                      <span className="block font-mono">{c.code}</span>
                      <span className="block text-xs text-bone/45">{c.recipient_name ?? 'sin destinatario'}{c.purchaser_name ? ` · de ${c.purchaser_name}` : ''}</span>
                    </span>
                    <span className="font-mono text-[11px]">
                      {formatMoney(c.balance_cents)} de {formatMoney(c.initial_cents)} {c.expires_at ? `· vence ${formatDate(c.expires_at)}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </ScrollBox>
          )}
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className={sectionNote}>Sin servicio elegido, el paquete sirve para cualquier servicio. Validez 0 = no vence.</p>
            <button type="button" onClick={() => setModal('new-package')} className="btn-brass shrink-0"><PlusIcon className="h-3.5 w-3.5" />Nuevo paquete</button>
          </div>
          {packages.length === 0 ? <EmptyState text="Todavía no hay paquetes. Creá el primero." /> : (
            <ScrollBox label="Paquetes que ofrecés">
              <ul className="divide-y divide-bone/10">
                {packages.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                    <span className={`min-w-0 ${p.is_active ? '' : 'text-bone/40 line-through'}`}>
                      <span className="block font-medium">{p.name}</span>
                      <span className="block font-mono text-[10px] uppercase tracking-[0.12em] text-bone/40">
                        {p.sessions} × {p.service_name ?? 'cualquier servicio'} · {formatMoney(p.price_cents)} · {p.validity_days || '∞'} días
                      </span>
                    </span>
                    <button type="button" onClick={() => setModal(p)} className="btn-outline-light px-3 py-2 text-[9px]">Editar</button>
                  </li>
                ))}
              </ul>
            </ScrollBox>
          )}
        </>
      )}

      {modal === 'sell-package' && (
        <Modal title="Vender un paquete" subtitle="Paquetes y regalos" onClose={() => setModal(null)}>
          <SellPackage packages={packages.filter((p) => p.is_active)} onSold={async () => { setModal(null); await load() }} />
        </Modal>
      )}
      {modal === 'sell-card' && (
        <Modal title="Vender una tarjeta de regalo" subtitle="Paquetes y regalos" onClose={() => setModal(null)}>
          <SellGiftCard onSold={load} />
        </Modal>
      )}
      {(modal === 'new-package' || (modal && typeof modal === 'object')) && (
        <Modal title={modal === 'new-package' ? 'Nuevo paquete' : modal.name} subtitle="Paquetes que ofrecés" onClose={() => setModal(null)}>
          <PackageForm initial={modal === 'new-package' ? null : modal} services={services} onCancel={() => setModal(null)} onSaved={async () => { setModal(null); await load() }} />
        </Modal>
      )}
    </div>
  )
}

function PackageForm({ initial, services, onCancel, onSaved }: { initial: AdminPackage | null; services: AdminService[]; onCancel: () => void; onSaved: () => Promise<void> }) {
  const { toast } = useToast()
  const [draft, setDraft] = useState(
    initial
      ? { name: initial.name, description: initial.description ?? '', service_id: initial.service_id ? String(initial.service_id) : '', sessions: String(initial.sessions), price: (initial.price_cents / 100).toFixed(2), validity_days: String(initial.validity_days), is_active: initial.is_active }
      : { name: '', description: '', service_id: '', sessions: '4', price: '', validity_days: '90', is_active: true },
  )
  const [saving, setSaving] = useState(false)
  const set = (patch: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...patch }))

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      const res = await api.admin.savePackage(
        {
          name: draft.name,
          description: draft.description || null,
          service_id: draft.service_id ? Number(draft.service_id) : null,
          sessions: Number(draft.sessions) || 1,
          price_cents: toCents(draft.price),
          validity_days: Number(draft.validity_days) || 0,
          is_active: draft.is_active,
        },
        initial?.id,
      )
      toast(res.message)
      await onSaved()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar el paquete.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <p className={sectionNote}>Sin servicio elegido, el paquete sirve para cualquier servicio. Validez 0 = no vence.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nombre" value={draft.name} onChange={(v) => set({ name: v })} required placeholder="4 cortes clásicos" />
        <Select
          label="Servicio"
          value={draft.service_id}
          onChange={(v) => set({ service_id: v })}
          options={[['', 'Cualquier servicio'], ...services.map((s): [string, string] => [String(s.id), s.name])]}
        />
        <Field label="Sesiones" type="number" value={draft.sessions} onChange={(v) => set({ sessions: v })} min={1} required />
        <Field label="Precio (Q)" value={draft.price} onChange={(v) => set({ price: v })} required />
        <Field label="Validez (días)" type="number" value={draft.validity_days} onChange={(v) => set({ validity_days: v })} min={0} />
        <label className="flex items-end gap-2 pb-2 text-xs text-bone/60">
          <input type="checkbox" className="accent-brass" checked={draft.is_active} onChange={(e) => set({ is_active: e.target.checked })} /> A la venta
        </label>
      </div>
      <TextArea label="Descripción (opcional)" value={draft.description} onChange={(v) => set({ description: v })} rows={2} />
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="btn-brass disabled:opacity-50">{saving ? 'Guardando…' : initial ? 'Guardar paquete' : 'Crear paquete'}</button>
        <button type="button" onClick={onCancel} className="btn-outline-light">Cancelar</button>
      </div>
    </form>
  )
}

function SellPackage({ packages, onSold }: { packages: AdminPackage[]; onSold: () => Promise<void> }) {
  const { toast } = useToast()
  const [packageId, setPackageId] = useState('')
  const [email, setEmail] = useState('')
  const [method, setMethod] = useState<CashMethod>('cash')
  const [saving, setSaving] = useState(false)

  const sell = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      const res = await api.admin.sellPackage({ package_id: Number(packageId), client_email: email, payment_method: method })
      toast(res.message)
      await onSold()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos vender el paquete.', 'error')
    } finally {
      setSaving(false)
    }
  }

  if (packages.length === 0) return <EmptyState text="No hay paquetes a la venta." />

  return (
    <form onSubmit={sell} className="space-y-4">
      <p className={sectionNote}>El cliente necesita cuenta (lo busca por correo). El cobro entra a la caja de hoy.</p>
      <Select
        label="Paquete"
        value={packageId}
        onChange={setPackageId}
        options={[['', 'Elegí…'], ...packages.map((p): [string, string] => [String(p.id), `${p.name} · ${formatMoney(p.price_cents)}`])]}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Correo del cliente" type="email" value={email} onChange={setEmail} required />
        <Select label="Pagó con" value={method} onChange={(v) => setMethod(v as CashMethod)} options={methodOptions} />
      </div>
      <button type="submit" disabled={!packageId || saving} className="btn-brass disabled:opacity-40">{saving ? 'Vendiendo…' : 'Vender'}</button>
    </form>
  )
}

function SellGiftCard({ onSold }: { onSold: () => Promise<void> }) {
  const { toast } = useToast()
  const [amount, setAmount] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [message, setMessage] = useState('')
  const [days, setDays] = useState('365')
  const [method, setMethod] = useState<CashMethod>('cash')
  const [saving, setSaving] = useState(false)
  // La tarjeta recién creada: la ventana queda abierta mostrando el código para entregarlo.
  const [last, setLast] = useState<GiftCardInfo | null>(null)

  const sell = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      const res = await api.admin.sellGiftCard({
        amount_cents: toCents(amount),
        purchaser_name: from || undefined,
        recipient_name: to || undefined,
        message: message || undefined,
        validity_days: Number(days) || 0,
        payment_method: method,
      })
      toast(res.message)
      setLast(res.data)
      setAmount('')
      setFrom('')
      setTo('')
      setMessage('')
      await onSold()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos crear la tarjeta.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      {last && (
        <div className="border border-brass/40 bg-brass/[0.06] p-4 text-sm">
          Código para entregar: <span className="font-mono text-lg tracking-[0.1em]">{last.code}</span> · {formatMoney(last.initial_cents)}
          {last.expires_at ? ` · vence ${formatDate(last.expires_at)}` : ''}
        </div>
      )}
      <form onSubmit={sell} className="space-y-4">
        <p className={sectionNote}>Se paga ahora y se usa como medio de pago (con el código) hasta agotar el saldo. Mínimo Q10.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Monto (Q)" value={amount} onChange={setAmount} required />
          <Select label="Pagó con" value={method} onChange={(v) => setMethod(v as CashMethod)} options={methodOptions} />
          <Field label="De (opcional)" value={from} onChange={setFrom} />
          <Field label="Para (opcional)" value={to} onChange={setTo} />
          <Field label="Validez (días, 0 = no vence)" type="number" value={days} onChange={setDays} min={0} />
        </div>
        <TextArea label="Mensaje (opcional)" value={message} onChange={setMessage} rows={2} />
        <button type="submit" disabled={saving} className="btn-brass disabled:opacity-50">{saving ? 'Creando…' : last ? 'Crear otra tarjeta' : 'Crear tarjeta'}</button>
      </form>
    </div>
  )
}
