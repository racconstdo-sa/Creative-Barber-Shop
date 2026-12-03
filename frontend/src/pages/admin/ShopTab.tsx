// Admin · ShopTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { PencilSquareIcon, PlusIcon, ShoppingBagIcon, TrashIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import { formatDateTimeFull, formatMoney } from '../../lib/format'
import type { AdminInventoryMovement, AdminProduct } from '../../types'
import { Card, EmptyState, Field, FormActions, ImageField, LoadingRows, SectionHeader, Select, Tag, TextArea, Toggle } from './ui'

export type ProductDraft = {
  name: string
  sku: string
  description: string
  price: string
  cost: string
  image_url: string
  category: string
  supplier: string
  stock: string
  reorder_point: string
  sort: string
  is_active: boolean
}

export const emptyProduct: ProductDraft = {
  name: '',
  sku: '',
  description: '',
  price: '0',
  cost: '0',
  image_url: '',
  category: 'merch',
  supplier: '',
  stock: '0',
  reorder_point: '0',
  sort: '0',
  is_active: true,
}

export function ShopTab() {
  const { toast } = useToast()
  const [items, setItems] = useState<AdminProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<AdminProduct | 'new' | null>(null)
  const [busy, setBusy] = useState<number | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await api.admin.products()
      setItems(result.data)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar la tienda.', 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    void load()
  }, [load])

  const archive = async (item: AdminProduct) => {
    setBusy(item.id)
    try {
      const result = await api.admin.deleteProduct(item.id)
      toast(result.message, 'info')
      await load()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos archivar el producto.', 'error')
    } finally {
      setBusy(null)
    }
  }

  const toggle = async (item: AdminProduct) => {
    setBusy(item.id)
    try {
      await api.admin.updateProduct(item.id, { ...item, is_active: !item.is_active })
      await load()
      toast(item.is_active ? 'Producto oculto de la tienda.' : 'Producto publicado de nuevo.', 'info')
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos actualizar el producto.', 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Tienda"
        description="Los productos de /tienda. Archivar un producto lo oculta sin borrar el historial de pedidos."
        action={
          <button type="button" onClick={() => setEditing('new')} className="btn-brass">
            <PlusIcon className="h-3.5 w-3.5" />
            Nuevo producto
          </button>
        }
      />

      {editing && (
        <ProductForm
          key={editing === 'new' ? 'new' : editing.id}
          initial={editing === 'new' ? null : editing}
          onCancel={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null)
            await load()
          }}
        />
      )}

      {loading ? (
        <LoadingRows />
      ) : items.length === 0 ? (
        <EmptyState text="Todavía no hay productos en la tienda." />
      ) : (
        <div className="divide-y divide-bone/10 border-y border-bone/10">
          {items.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
              <div className="flex min-w-0 items-center gap-4">
                {item.image_url ? (
                  <img
                    src={item.image_url}
                    alt={item.name}
                    className="h-14 w-14 shrink-0 object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center border border-bone/15 text-bone/30">
                    <ShoppingBagIcon className="h-5 w-5" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className={`text-sm font-medium ${item.is_active ? '' : 'text-bone/40 line-through'}`}>
                      {item.name}
                    </p>
                    <Tag>{item.category}</Tag>
                    {item.sku && <Tag>SKU {item.sku}</Tag>}
                    {item.low_stock && item.is_active && <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-amber-300">Stock bajo</span>}
                    {!item.is_active && <Tag>archivado</Tag>}
                  </div>
                  <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-bone/35">
                    {formatMoney(item.price_cents)} · costo {formatMoney(item.cost_cents || 0)} · margen {formatMoney(item.margin_cents || 0)} · stock {item.stock}/{item.reorder_point ?? 0}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void toggle(item)}
                  disabled={busy === item.id}
                  className="border border-bone/20 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/60 transition-colors hover:border-bone hover:text-bone disabled:opacity-40"
                >
                  {item.is_active ? 'Ocultar' : 'Publicar'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(item)}
                  className="inline-flex items-center gap-1.5 border border-bone/20 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/60 transition-colors hover:border-bone hover:text-bone"
                >
                  <PencilSquareIcon className="h-3.5 w-3.5" />
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => void archive(item)}
                  disabled={busy === item.id}
                  className="inline-flex items-center gap-1.5 border border-red-500/30 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-red-200/70 transition-colors hover:border-red-400 hover:text-red-200 disabled:opacity-40"
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                  Archivar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <InventoryMovementsPanel />
    </div>
  )
}

export function InventoryMovementsPanel() {
  const { toast } = useToast()
  const [items, setItems] = useState<AdminInventoryMovement[]>([])
  const [products, setProducts] = useState<AdminProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [draft, setDraft] = useState({ product_id: '', quantity: '', unit_cost_cents: '', reason: 'adjustment', note: '' })

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [res, prods] = await Promise.all([api.admin.inventoryMovements({ per_page: 20 }), api.admin.products()])
      setItems(res.data)
      setProducts(prods.data)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar inventario.', 'error')
    } finally { setLoading(false) }
  }, [toast])
  useEffect(() => { void load() }, [load])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!draft.product_id || !draft.quantity) return
    setSaving(true)
    try {
      await api.admin.createInventoryMovement({
        product_id: Number(draft.product_id),
        quantity: Number(draft.quantity),
        unit_cost_cents: draft.unit_cost_cents ? Number(draft.unit_cost_cents) : undefined,
        reason: draft.reason,
        note: draft.note || undefined,
      })
      toast('Movimiento registrado.')
      setDraft({ product_id: '', quantity: '', unit_cost_cents: '', reason: 'adjustment', note: '' })
      await load()
    } catch (cause) { toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos registrar el movimiento.', 'error') }
    finally { setSaving(false) }
  }

  return (
    <Card title="Movimientos de inventario" description="Kardex avanzado con ajustes manuales, costo unitario y motivo.">
      <form onSubmit={submit} className="mb-5 grid gap-3 border border-bone/10 p-3 sm:grid-cols-2 lg:grid-cols-6">
        <label className="block">
          <span className="mb-1 block font-mono text-[9px] uppercase tracking-[0.14em] text-bone/45">Producto</span>
          <select value={draft.product_id} onChange={(e) => setDraft((d) => ({ ...d, product_id: e.target.value }))} className="field-light" required>
            <option value="">Seleccionar...</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name} (stock {p.stock})</option>)}
          </select>
        </label>
        <Field label="Cantidad (+/-)" type="number" value={draft.quantity} onChange={(v) => setDraft((d) => ({ ...d, quantity: v }))} required />
        <Field label="Costo unit. centavos" type="number" value={draft.unit_cost_cents} onChange={(v) => setDraft((d) => ({ ...d, unit_cost_cents: v }))} />
        <Select label="Motivo" value={draft.reason} onChange={(v) => setDraft((d) => ({ ...d, reason: v }))} options={[{value:'purchase',label:'Compra'},{value:'adjustment',label:'Ajuste'},{value:'damage',label:'Daño'},{value:'return',label:'Devolución'},{value:'count',label:'Conteo'},{value:'initial',label:'Inicial'},{value:'other',label:'Otro'}]} />
        <Field label="Nota" value={draft.note} onChange={(v) => setDraft((d) => ({ ...d, note: v }))} />
        <div className="flex items-end"><button type="submit" disabled={saving} className="btn-brass w-full disabled:opacity-40">{saving ? 'Guardando...' : 'Registrar'}</button></div>
      </form>

      {loading ? <LoadingRows /> : items.length === 0 ? <EmptyState text="Todavía no hay movimientos registrados." /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-bone/10 text-left font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40"><th className="py-2 pr-2">Fecha</th><th className="py-2 pr-2">Producto</th><th className="py-2 pr-2">Tipo/Motivo</th><th className="py-2 pr-2">Cant.</th><th className="py-2 pr-2">Stock</th><th className="py-2 pr-2">Costo</th><th className="py-2">Nota</th></tr></thead>
            <tbody>
              {items.map((m) => (
                <tr key={m.id} className="border-b border-bone/5 align-top">
                  <td className="py-2 pr-2 font-mono text-[10px] text-bone/45 whitespace-nowrap">{m.created_at ? formatDateTimeFull(m.created_at) : '—'}</td>
                  <td className="py-2 pr-2">{m.product_name || `#${m.product_id}`}</td>
                  <td className="py-2 pr-2 font-mono text-[10px] text-bone/45">{m.type}{m.reason ? ` / ${m.reason}` : ''}</td>
                  <td className={`py-2 pr-2 font-mono text-[10px] ${m.quantity > 0 ? 'text-emerald-300' : 'text-red-300'}`}>{m.quantity > 0 ? `+${m.quantity}` : m.quantity}</td>
                  <td className="py-2 pr-2 font-mono text-[10px] text-bone/45">{m.stock_before} → {m.stock_after}</td>
                  <td className="py-2 pr-2 font-mono text-[10px] text-bone/45">{m.unit_cost_cents != null ? formatMoney(m.unit_cost_cents) : '—'}</td>
                  <td className="py-2 text-xs text-bone/50">{m.note || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

export function ProductForm({
  initial,
  onCancel,
  onSaved,
}: {
  initial: AdminProduct | null
  onCancel: () => void
  onSaved: () => Promise<void>
}) {
  const { toast } = useToast()
  const [draft, setDraft] = useState<ProductDraft>(
    initial
      ? {
          name: initial.name,
          sku: initial.sku ?? '',
          description: initial.description ?? '',
          price: (initial.price_cents / 100).toFixed(2),
          cost: ((initial.cost_cents ?? 0) / 100).toFixed(2),
          image_url: initial.image_url ?? '',
          category: initial.category,
          supplier: initial.supplier ?? '',
          stock: String(initial.stock),
          reorder_point: String(initial.reorder_point ?? 0),
          sort: String(initial.sort),
          is_active: initial.is_active,
        }
      : emptyProduct,
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const set = (patch: Partial<ProductDraft>) => setDraft((current) => ({ ...current, ...patch }))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError(null)

    const payload = {
      name: draft.name,
      sku: draft.sku || null,
      description: draft.description,
      price_cents: Math.round(Number(draft.price) * 100),
      cost_cents: Math.round(Number(draft.cost || 0) * 100),
      image_url: draft.image_url,
      category: draft.category,
      supplier: draft.supplier || null,
      stock: Number(draft.stock) || 0,
      reorder_point: Number(draft.reorder_point) || 0,
      sort: Number(draft.sort) || 0,
      is_active: draft.is_active,
    }

    try {
      const result = initial
        ? await api.admin.updateProduct(initial.id, payload)
        : await api.admin.createProduct(payload)
      toast(result.message)
      await onSaved()
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar el producto.'
      setError(message)
      toast(message, 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="border border-brass/40 bg-white/[0.04] p-5 sm:p-6">
      <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-brass">
        {initial ? `Editando · ${initial.name}` : 'Nuevo producto'}
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Nombre" value={draft.name} onChange={(value) => set({ name: value })} required />
        <Field label="SKU" value={draft.sku} onChange={(value) => set({ sku: value })} />
        <Field label="Categoría" value={draft.category} onChange={(value) => set({ category: value })} required />
        <Field label="Proveedor" value={draft.supplier} onChange={(value) => set({ supplier: value })} />
        <Field label="Precio venta (Q)" type="number" value={draft.price} onChange={(value) => set({ price: value })} min={0} step="0.01" required />
        <Field label="Costo (Q)" type="number" value={draft.cost} onChange={(value) => set({ cost: value })} min={0} step="0.01" />
        <Field label="Stock" type="number" value={draft.stock} onChange={(value) => set({ stock: value })} min={0} required />
        <Field label="Punto de reorden" type="number" value={draft.reorder_point} onChange={(value) => set({ reorder_point: value })} min={0} />
        <Field label="Orden" type="number" value={draft.sort} onChange={(value) => set({ sort: value })} min={0} />
        <div className="flex items-end">
          <Toggle label="Visible en la tienda" checked={draft.is_active} onChange={(value) => set({ is_active: value })} />
        </div>
      </div>

      <div className="mt-4">
        <TextArea label="Descripción" value={draft.description} onChange={(value) => set({ description: value })} rows={2} />
      </div>

      <div className="mt-4">
        <ImageField label="Foto del producto" value={draft.image_url} onChange={(value) => set({ image_url: value })} />
      </div>

      <FormActions error={error} saving={saving} onCancel={onCancel} />
    </form>
  )
}

/* ------------------------------------------------------------------ */
/* Piezas compartidas                                                  */
/* ------------------------------------------------------------------ */
