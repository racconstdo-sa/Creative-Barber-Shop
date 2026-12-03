// Admin · Paquetes y tarjetas de regalo: definir paquetes, venderlos a clientes y emitir tarjetas.
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import { cashMethodLabels, formatDate, formatMoney } from '../../lib/format'
import type { AdminPackage, AdminService, CashMethod, CustomerPackageInfo, GiftCardInfo } from '../../types'
import { Card, EmptyState, Field, SectionHeader, Select, Tag, TextArea } from './ui'

const toCents = (value: string) => Math.max(0, Math.round((Number(value.replace(',', '.')) || 0) * 100))
const methodOptions = Object.entries(cashMethodLabels).map(([value, label]) => ({ value, label }))

type SoldPackage = CustomerPackageInfo & { client: { id: number; name: string; email: string } | null; price_paid_cents: number }

export function PrepaidTab() {
  const { toast } = useToast()
  const [packages, setPackages] = useState<AdminPackage[]>([])
  const [canEdit, setCanEdit] = useState(false)
  const [services, setServices] = useState<AdminService[]>([])
  const [sold, setSold] = useState<SoldPackage[]>([])
  const [cards, setCards] = useState<GiftCardInfo[]>([])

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
    }
  }, [toast])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Paquetes y regalos"
        description="Paquetes prepagos (p. ej. 4 cortes) y tarjetas de regalo. La venta entra a la caja del día; cuando el cliente los usa, se cobran con «Paquete» o «Tarjeta de regalo» y no vuelven a sumar."
      />

      {canEdit && <PackageEditor packages={packages} services={services} onSaved={load} />}
      <SellPackage packages={packages.filter((p) => p.is_active)} onSold={load} />

      <Card title="Paquetes vendidos">
        {sold.length === 0 ? (
          <EmptyState text="Todavía no se vendieron paquetes." />
        ) : (
          <div className="divide-y divide-bone/10 border-y border-bone/10">
            {sold.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>
                  {p.client?.name ?? '—'} <span className="text-bone/40">· {p.name} · {p.code}</span>
                </span>
                <span className="flex items-center gap-2 font-mono text-[11px]">
                  {p.remaining}/{p.sessions_total} sesiones {p.expires_at ? `· vence ${formatDate(p.expires_at)}` : ''}
                  {!p.usable && <Tag>agotado/vencido</Tag>}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <SellGiftCard onSold={load} />

      <Card title="Tarjetas de regalo emitidas">
        {cards.length === 0 ? (
          <EmptyState text="Todavía no hay tarjetas de regalo." />
        ) : (
          <div className="divide-y divide-bone/10 border-y border-bone/10">
            {cards.map((c) => (
              <div key={c.code} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>
                  <span className="font-mono">{c.code}</span>
                  <span className="text-bone/40"> · {c.recipient_name ?? 'sin destinatario'}{c.purchaser_name ? ` · de ${c.purchaser_name}` : ''}</span>
                </span>
                <span className="font-mono text-[11px]">
                  {formatMoney(c.balance_cents)} de {formatMoney(c.initial_cents)} {c.expires_at ? `· vence ${formatDate(c.expires_at)}` : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}

function PackageEditor({ packages, services, onSaved }: { packages: AdminPackage[]; services: AdminService[]; onSaved: () => Promise<void> }) {
  const { toast } = useToast()
  const empty = { id: 0, name: '', description: '', service_id: '', sessions: '4', price: '', validity_days: '90', is_active: true }
  const [draft, setDraft] = useState(empty)
  const set = (patch: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...patch }))

  const save = async (event: FormEvent) => {
    event.preventDefault()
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
        draft.id || undefined,
      )
      toast(res.message)
      setDraft(empty)
      await onSaved()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar el paquete.', 'error')
    }
  }

  return (
    <Card title="Paquetes que ofrecés" description="Sin servicio elegido, el paquete sirve para cualquier servicio. Validez 0 = no vence.">
      {packages.length > 0 && (
        <div className="mb-4 divide-y divide-bone/10 border-y border-bone/10">
          {packages.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span className={p.is_active ? '' : 'text-bone/40 line-through'}>
                {p.name} <span className="text-bone/40">· {p.sessions} × {p.service_name ?? 'cualquier servicio'} · {formatMoney(p.price_cents)} · {p.validity_days || '∞'} días</span>
              </span>
              <button
                type="button"
                onClick={() => setDraft({ id: p.id, name: p.name, description: p.description ?? '', service_id: p.service_id ? String(p.service_id) : '', sessions: String(p.sessions), price: (p.price_cents / 100).toFixed(2), validity_days: String(p.validity_days), is_active: p.is_active })}
                className="btn-outline-light text-[9px]"
              >
                Editar
              </button>
            </div>
          ))}
        </div>
      )}
      <form onSubmit={save} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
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
            <input type="checkbox" checked={draft.is_active} onChange={(e) => set({ is_active: e.target.checked })} /> A la venta
          </label>
        </div>
        <TextArea label="Descripción (opcional)" value={draft.description} onChange={(v) => set({ description: v })} rows={2} />
        <div className="flex gap-2">
          <button type="submit" className="btn-brass">{draft.id ? 'Guardar paquete' : 'Crear paquete'}</button>
          {draft.id ? <button type="button" onClick={() => setDraft(empty)} className="btn-outline-light">Cancelar</button> : null}
        </div>
      </form>
    </Card>
  )
}

function SellPackage({ packages, onSold }: { packages: AdminPackage[]; onSold: () => Promise<void> }) {
  const { toast } = useToast()
  const [packageId, setPackageId] = useState('')
  const [email, setEmail] = useState('')
  const [method, setMethod] = useState<CashMethod>('cash')

  const sell = async (event: FormEvent) => {
    event.preventDefault()
    try {
      const res = await api.admin.sellPackage({ package_id: Number(packageId), client_email: email, payment_method: method })
      toast(res.message)
      setEmail('')
      await onSold()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos vender el paquete.', 'error')
    }
  }

  return (
    <Card title="Vender un paquete" description="El cliente necesita cuenta (lo busca por correo). El cobro entra a la caja de hoy.">
      {packages.length === 0 ? (
        <EmptyState text="No hay paquetes a la venta." />
      ) : (
        <form onSubmit={sell} className="grid items-end gap-3 sm:grid-cols-[1.2fr_1.2fr_1fr_auto]">
          <Select
            label="Paquete"
            value={packageId}
            onChange={setPackageId}
            options={[['', 'Elegí…'], ...packages.map((p): [string, string] => [String(p.id), `${p.name} · ${formatMoney(p.price_cents)}`])]}
          />
          <Field label="Correo del cliente" type="email" value={email} onChange={setEmail} required />
          <Select label="Pagó con" value={method} onChange={(v) => setMethod(v as CashMethod)} options={methodOptions} />
          <button type="submit" disabled={!packageId} className="btn-brass disabled:opacity-40">Vender</button>
        </form>
      )}
    </Card>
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
  const [last, setLast] = useState<GiftCardInfo | null>(null)

  const sell = async (event: FormEvent) => {
    event.preventDefault()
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
    }
  }

  return (
    <Card title="Vender una tarjeta de regalo" description="Se paga ahora y se usa como medio de pago (con el código) hasta agotar el saldo. Mínimo Q10.">
      <form onSubmit={sell} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Monto (Q)" value={amount} onChange={setAmount} required />
          <Field label="De (opcional)" value={from} onChange={setFrom} />
          <Field label="Para (opcional)" value={to} onChange={setTo} />
          <Field label="Validez (días, 0 = no vence)" type="number" value={days} onChange={setDays} min={0} />
          <Select label="Pagó con" value={method} onChange={(v) => setMethod(v as CashMethod)} options={methodOptions} />
        </div>
        <TextArea label="Mensaje (opcional)" value={message} onChange={setMessage} rows={2} />
        <button type="submit" className="btn-brass">Crear tarjeta</button>
      </form>
      {last && (
        <div className="mt-4 border border-brass/40 bg-brass/[0.06] p-4 text-sm">
          Código para entregar: <span className="font-mono text-lg tracking-[0.1em]">{last.code}</span> · {formatMoney(last.initial_cents)}
          {last.expires_at ? ` · vence ${formatDate(last.expires_at)}` : ''}
        </div>
      )}
    </Card>
  )
}
