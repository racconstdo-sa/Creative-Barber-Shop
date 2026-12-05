// Admin · ShopTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { AdjustmentsHorizontalIcon, ArrowUturnLeftIcon, DocumentArrowDownIcon, ExclamationTriangleIcon, MagnifyingGlassIcon, PencilSquareIcon, PlusIcon, ShoppingBagIcon, TrashIcon } from '@heroicons/react/24/outline'
import { useSettings } from '../../context/SettingsContext'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import { DateInput } from '../../components/DateInput'
import { cashMethodLabels, formatDate, formatDateTimeFull, formatMoney, paymentLabels, todayISO } from '../../lib/format'
import type { AdminProduct, AdminPurchase, PriceAlert, ProductAvailability, ShopListFilters, ShopState } from '../../types'
import { EmptyState, Field, FormActions, ImageField, LoadMore, LoadingRows, Modal, ScrollBox, SectionHeader, SubTabs, Tag, TextArea, Toggle, usePagedList, useRememberedTab } from './ui'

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

const availabilityLabels: Record<ProductAvailability, string> = {
  available: 'Disponible',
  sold_out: 'Agotado',
  hidden: 'Oculto',
  archived: 'Archivado',
}

const availabilityStyles: Record<ProductAvailability, string> = {
  available: 'border-emerald-400/40 text-emerald-300',
  sold_out: 'border-amber-400/40 text-amber-300',
  hidden: 'border-bone/25 text-bone/50',
  archived: 'border-red-400/30 text-red-200/60',
}

type ProductFilter = 'all' | ProductAvailability

const filterOptions: { key: ProductFilter; label: string }[] = [
  { key: 'all', label: 'Todos' },
  { key: 'available', label: 'Disponibles' },
  { key: 'sold_out', label: 'Agotados' },
  { key: 'hidden', label: 'Ocultos' },
  { key: 'archived', label: 'Archivados' },
]

export function AvailabilityBadge({ status }: { status: ProductAvailability }) {
  return (
    <span className={`border px-2 py-0.5 font-mono text-[8px] uppercase tracking-[0.12em] ${availabilityStyles[status]}`}>
      {availabilityLabels[status]}
    </span>
  )
}

const shopSections = [
  { key: 'products', label: 'Productos' },
  { key: 'purchases', label: 'Compras' },
  { key: 'sales', label: 'Ventas' },
] as const
type ShopSection = (typeof shopSections)[number]['key']
const shopSectionKeys = shopSections.map((t) => t.key)

export function ShopTab({ focusProductId, onFocusHandled }: { focusProductId?: number | null; onFocusHandled?: () => void } = {}) {
  const { toast } = useToast()
  const { refresh: refreshSettings } = useSettings()
  const [section, setSection] = useRememberedTab<ShopSection>('shop', shopSectionKeys)
  const [items, setItems] = useState<AdminProduct[]>([])
  const [shop, setShop] = useState<ShopState | null>(null)
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<AdminProduct | 'new' | null>(null)
  const [busy, setBusy] = useState<number | null>(null)
  const [switching, setSwitching] = useState(false)
  const [filter, setFilter] = useState<ProductFilter>('all')
  const [search, setSearch] = useState('')
  // Costo anterior de los productos que la última compra dejó con alerta de precio.
  const [recentAlerts, setRecentAlerts] = useState<Record<number, PriceAlert>>({})

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await api.admin.products()
      setItems(result.data)
      setShop(result.shop)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar la tienda.', 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  // Recarga productos y ajustes públicos (menú, inicio, carrito) después de un cambio.
  const reload = useCallback(async () => {
    await Promise.all([load(), refreshSettings()])
  }, [load, refreshSettings])

  useEffect(() => {
    void load()
  }, [load])

  const switchShop = async (enabled: boolean) => {
    setSwitching(true)
    try {
      const result = await api.admin.updateShop(enabled)
      setShop(result.shop)
      await refreshSettings()
      toast(result.message, enabled ? 'success' : 'info')
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cambiar el estado de la tienda.', 'error')
    } finally {
      setSwitching(false)
    }
  }

  const run = async (item: AdminProduct, action: () => Promise<{ message: string }>, fallback: string) => {
    setBusy(item.id)
    try {
      const result = await action()
      toast(result.message, 'info')
      await reload()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : fallback, 'error')
    } finally {
      setBusy(null)
    }
  }

  const archive = (item: AdminProduct) => {
    if (!window.confirm(`¿Archivar "${item.name}"? Sale del catálogo; su stock se conserva. Podés restaurarlo después.`)) return
    void run(item, () => api.admin.deleteProduct(item.id), 'No pudimos archivar el producto.')
  }

  const toggle = (item: AdminProduct) =>
    void run(
      item,
      async () => {
        await api.admin.updateProduct(item.id, { ...item, is_active: !item.is_active })
        return {
          message: item.is_active
            ? 'Producto oculto: ya no lo ve el público.'
            : item.stock > 0
              ? 'Producto publicado y a la venta.'
              : 'Producto publicado como agotado: se ve en la tienda pero no se puede comprar.',
        }
      },
      'No pudimos actualizar el producto.',
    )

  // Llegada desde el Dashboard ("Modificar precio"): abre la ficha de ese producto.
  useEffect(() => {
    if (!focusProductId || loading) return
    const item = items.find((product) => product.id === focusProductId)
    if (item) {
      setSection('products')
      setEditing(item)
    }
    onFocusHandled?.()
    // Solo cuando llega un foco nuevo o terminan de cargar los productos.
  }, [focusProductId, loading, items])

  const priceAlerts = items.filter((item) => item.price_alert)
  const counts = items.reduce<Record<ProductFilter, number>>(
    (acc, item) => {
      acc[item.availability] += 1
      if (item.availability !== 'archived') acc.all += 1
      return acc
    },
    { all: 0, available: 0, sold_out: 0, hidden: 0, archived: 0 },
  )
  const needle = search.trim().toLowerCase()
  const visibleItems = items.filter(
    (item) =>
      (filter === 'all' ? item.availability !== 'archived' : item.availability === filter) &&
      (!needle || [item.name, item.sku, item.category, item.supplier].some((v) => (v ?? '').toLowerCase().includes(needle))),
  )

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Tienda"
        description="Los productos de /tienda. Ocultar lo saca de la vista del público; archivar lo retira del catálogo sin borrar el historial de pedidos."
        action={
          <button type="button" onClick={() => { setSection('products'); setEditing('new') }} className="btn-brass">
            <PlusIcon className="h-3.5 w-3.5" />
            Nuevo producto
          </button>
        }
      />

      <ShopSwitch shop={shop} switching={switching} onChange={(enabled) => void switchShop(enabled)} />

      <SubTabs
        label="Secciones de la tienda"
        value={section}
        onChange={setSection}
        tabs={shopSections.map((t) => ({ key: t.key, label: t.label, count: t.key === 'products' && !loading ? counts.all : undefined, alert: t.key === 'products' && priceAlerts.length > 0 }))}
      />

      {section === 'products' && (
        <>
          {priceAlerts.length > 0 && (
            <section className="border border-red-400/40 bg-red-500/[0.06] p-4">
              <div className="flex items-start gap-3">
                <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 shrink-0 text-red-300" />
                <div className="min-w-0 flex-1">
                  <p className="font-display text-base font-extrabold tracking-tight text-red-100">
                    Alerta de precio: {priceAlerts.length} producto(s) cuestan lo mismo o más de lo que se venden
                  </p>
                  <p className="mt-1 text-xs text-red-100/60">El costo de la última compra iguala o supera el precio de venta. Modificá el precio para no vender con pérdida.</p>
                  {/* Con muchas alertas la lista tiene su propio scroll y no empuja los productos. */}
                  <div className="mt-3 max-h-56 divide-y divide-red-400/15 overflow-y-auto overscroll-contain border-y border-red-400/15">
                    {priceAlerts.map((item) => {
                      const recent = recentAlerts[item.id]
                      return (
                        <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                          <div className="min-w-0">
                            <p className="text-sm font-medium">{item.name}</p>
                            <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-bone/50">
                              venta {formatMoney(item.price_cents)} · costo <span className="text-red-300">{formatMoney(item.cost_cents || 0)}</span>
                              {recent && recent.previous_cost_cents > 0 && <> · antes costaba {formatMoney(recent.previous_cost_cents)}</>}
                            </p>
                          </div>
                          <button type="button" onClick={() => setEditing(item)} className="btn-brass px-3 py-2 text-[9px]">
                            <PencilSquareIcon className="h-3.5 w-3.5" />
                            Modificar precio
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            </section>
          )}

          {!loading && items.length > 0 && (
            <>
              <label className="relative block">
                <span className="sr-only">Buscar producto</span>
                <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-bone/35" />
                <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nombre, SKU, categoría o proveedor" className="field-light pl-9" />
              </label>
              <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1" role="group" aria-label="Filtrar por estado">
                {filterOptions.map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    aria-pressed={filter === option.key}
                    onClick={() => setFilter(option.key)}
                    className={`shrink-0 border px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] transition-colors ${
                      filter === option.key ? 'border-brass bg-brass/10 text-brass' : 'border-bone/15 text-bone/50 hover:border-bone/40 hover:text-bone'
                    }`}
                  >
                    {option.label} <span className="opacity-60">{counts[option.key]}</span>
                  </button>
                ))}
              </div>
            </>
          )}

          {loading ? (
            <LoadingRows />
          ) : items.length === 0 ? (
            <EmptyState text="Todavía no hay productos en la tienda." />
          ) : visibleItems.length === 0 ? (
            <EmptyState text={needle ? `No hay productos con «${search.trim()}» en este filtro.` : 'No hay productos con ese estado.'} />
          ) : (
            <ScrollBox label="Lista de productos">
              <ul className="divide-y divide-bone/10">
                {visibleItems.map((item) => (
                  <ProductRow key={item.id} item={item} busy={busy === item.id} onEdit={() => setEditing(item)} onToggle={() => toggle(item)} onArchive={() => archive(item)} onRestore={() => void run(item, () => api.admin.restoreProduct(item.id), 'No pudimos restaurar el producto.')} />
                ))}
              </ul>
              <p className="border-t border-bone/10 px-4 py-3 font-mono text-[9px] uppercase tracking-[0.14em] text-bone/35">{visibleItems.length} producto(s)</p>
            </ScrollBox>
          )}
        </>
      )}

      {section === 'purchases' && (
        <PurchasesPanel
          products={items}
          onSaved={async (alerts) => {
            if (alerts.length > 0) {
              setRecentAlerts((current) => ({ ...current, ...Object.fromEntries(alerts.map((alert) => [alert.product_id, alert])) }))
            }
            await reload()
          }}
        />
      )}

      {section === 'sales' && <SalesPanel products={items} />}

      {editing && (
        <Modal title={editing === 'new' ? 'Nuevo producto' : editing.name} subtitle={editing === 'new' ? 'Tienda' : `Editando${editing.sku ? ` · SKU ${editing.sku}` : ''}`} onClose={() => setEditing(null)}>
          <ProductForm
            key={editing === 'new' ? 'new' : editing.id}
            initial={editing === 'new' ? null : editing}
            onCancel={() => setEditing(null)}
            onSaved={async () => {
              setEditing(null)
              await reload()
            }}
          />
        </Modal>
      )}
    </div>
  )
}

function ProductRow({ item, busy, onEdit, onToggle, onArchive, onRestore }: { item: AdminProduct; busy: boolean; onEdit: () => void; onToggle: () => void; onArchive: () => void; onRestore: () => void }) {
  const small = 'inline-flex items-center gap-1.5 border px-2.5 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] transition-colors disabled:opacity-40'
  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <button type="button" onClick={item.availability === 'archived' ? undefined : onEdit} className="flex min-w-0 items-center gap-3 text-left">
        {item.image_url ? (
          <img src={item.image_url} alt="" className="h-12 w-12 shrink-0 object-cover" loading="lazy" />
        ) : (
          <span className="flex h-12 w-12 shrink-0 items-center justify-center border border-bone/15 text-bone/30">
            <ShoppingBagIcon className="h-5 w-5" />
          </span>
        )}
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-2">
            <span className={`text-sm font-medium ${item.availability === 'archived' ? 'text-bone/40 line-through' : item.availability === 'hidden' ? 'text-bone/50' : ''}`}>{item.name}</span>
            <AvailabilityBadge status={item.availability} />
            {item.price_alert && (
              <span className="inline-flex items-center gap-1 border border-red-400/40 px-2 py-0.5 font-mono text-[8px] uppercase tracking-[0.12em] text-red-300">
                <ExclamationTriangleIcon className="h-3 w-3" />
                Precio ≤ costo
              </span>
            )}
            {item.low_stock && item.availability === 'available' && <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-amber-300">Stock bajo</span>}
          </span>
          <span className="mt-1 block font-mono text-[10px] uppercase tracking-[0.12em] text-bone/35">
            {formatMoney(item.price_cents)} · costo {formatMoney(item.cost_cents || 0)} · margen {formatMoney(item.margin_cents || 0)} · stock {item.stock} · mín. {item.reorder_point ?? 0}
          </span>
          <span className="mt-1 flex flex-wrap gap-1.5">
            <Tag>{item.category}</Tag>
            {item.sku && <Tag>SKU {item.sku}</Tag>}
          </span>
        </span>
      </button>

      {item.availability === 'archived' ? (
        <button type="button" onClick={onRestore} disabled={busy} className={`${small} shrink-0 self-start border-bone/20 text-bone/60 hover:border-bone hover:text-bone sm:self-center`}>
          <ArrowUturnLeftIcon className="h-3.5 w-3.5" />
          Restaurar
        </button>
      ) : (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button type="button" onClick={onToggle} disabled={busy} className={`${small} border-bone/20 text-bone/60 hover:border-bone hover:text-bone`}>
            {item.is_active ? 'Ocultar' : 'Publicar'}
          </button>
          <button type="button" onClick={onEdit} className={`${small} border-bone/20 text-bone/60 hover:border-bone hover:text-bone`}>
            <PencilSquareIcon className="h-3.5 w-3.5" />
            Editar
          </button>
          <button type="button" onClick={onArchive} disabled={busy} aria-label={`Archivar ${item.name}`} className={`${small} border-red-500/30 text-red-200/70 hover:border-red-400 hover:text-red-200`}>
            <TrashIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Archivar</span>
          </button>
        </div>
      )}
    </li>
  )
}

/**
 * Ventas: pedidos de la tienda entregados y cobrados (lo que descontó stock).
 * Solo lectura; los estados se manejan en Admin > Pedidos.
 */
export function SalesPanel({ products }: { products: AdminProduct[] }) {
  const { toast } = useToast()
  const [filters, setFilters] = useState<ShopListFilters>(monthFilters)
  const applied = useDebounced(filters, 350)
  const [box, setBox] = useState<HTMLDivElement | null>(null)
  const fetchPage = useCallback((page: number) => api.admin.sales({ ...applied, page, per_page: 20 }), [applied])
  const list = usePagedList(fetchPage, (cause) => toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar las ventas.', 'error'))
  const summary = list.last?.summary

  return (
    <div className="space-y-4">
      <p className="text-xs text-bone/45">Pedidos de la tienda entregados y cobrados: lo que salió del stock. Los estados de cada pedido se manejan en Pedidos.</p>
      <ShopFilters value={filters} onChange={setFilters} products={products} searchPlaceholder="Pedido, cliente o N.º de comprobante" withPayment />

      {summary && <Totals items={[['Ventas', String(summary.sales)], ['Unidades', String(summary.units)], ['Total cobrado', formatMoney(summary.total_cents)]]} />}

      {list.loading ? (
        <LoadingRows />
      ) : list.items.length === 0 ? (
        <EmptyState text={hasFilters(filters) ? 'No hay ventas con estos filtros.' : 'Todavía no hay ventas. Aparecen acá cuando un pedido se marca como entregado y cobrado.'} />
      ) : (
        <ScrollBox ref={setBox} label="Lista de ventas">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="sticky top-0 bg-ink">
              <tr className="border-b border-bone/10 text-left font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40">
                <th className="px-3 py-2">Fecha</th>
                <th className="py-2 pr-3">Pedido</th>
                <th className="py-2 pr-3">Cliente</th>
                <th className="py-2 pr-3">Productos</th>
                <th className="py-2 pr-3">Total</th>
                <th className="py-2 pr-3">Pago</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((sale) => (
                <tr key={sale.id} className="border-b border-bone/5 align-top">
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-[10px] text-bone/50">{sale.paid_at ? formatDateTimeFull(sale.paid_at) : '—'}</td>
                  <td className="py-2 pr-3 font-mono text-[11px]">{sale.code}</td>
                  <td className="py-2 pr-3 text-xs text-bone/60">{sale.customer_name}</td>
                  <td className="py-2 pr-3 text-xs text-bone/70">
                    {sale.items.map((item) => (
                      <div key={item.id}>
                        {item.name} <span className="font-mono text-[10px] text-red-300">−{item.quantity}</span>
                      </div>
                    ))}
                  </td>
                  <td className="whitespace-nowrap py-2 pr-3 font-mono text-[10px] text-bone/60">
                    {formatMoney(sale.total_cents)}
                    {sale.discount_cents > 0 && <span className="block text-bone/35">desc. {formatMoney(sale.discount_cents)}</span>}
                  </td>
                  <td className="py-2 pr-3 text-xs text-bone/60">
                    {paymentLabels[sale.payment_method ?? ''] ?? '—'}
                    {sale.payment_reference && <span className="block font-mono text-[10px] text-bone/40">N.º {sale.payment_reference}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <LoadMore hasMore={list.hasMore} loading={list.loadingMore} onLoad={() => void list.loadMore()} root={box} total={list.total} shown={list.items.length} />
        </ScrollBox>
      )}
    </div>
  )
}

type PurchaseLine = { product_id: string; quantity: string; unit_cost: string }

const emptyLine: PurchaseLine = { product_id: '', quantity: '1', unit_cost: '' }

/**
 * Compras: la única forma de sumar stock. Cada compra lleva su documento
 * (número y archivo opcional) y una o más líneas de producto. Las ventas descuentan.
 */
export function PurchasesPanel({ products, onSaved }: { products: AdminProduct[]; onSaved: (alerts: PriceAlert[]) => Promise<void> }) {
  const { toast } = useToast()
  const [filters, setFilters] = useState<ShopListFilters>(monthFilters)
  const applied = useDebounced(filters, 350)
  const [open, setOpen] = useState(false)
  const [box, setBox] = useState<HTMLDivElement | null>(null)
  const fetchPage = useCallback((page: number) => api.admin.purchases({ ...applied, page, per_page: 20 }), [applied])
  const list = usePagedList(fetchPage, (cause) => toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar las compras.', 'error'))
  const summary = list.last?.summary

  const downloadDocument = async (purchase: AdminPurchase) => {
    try {
      await api.admin.purchaseDocument(purchase)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos descargar el documento.', 'error')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-xs text-bone/45">La única forma de cargar stock: registrá el documento de compra y cuántas unidades entraron de cada producto. Las ventas lo descuentan solas.</p>
        <button type="button" onClick={() => setOpen(true)} className="btn-brass">
          <PlusIcon className="h-3.5 w-3.5" />
          Registrar compra
        </button>
      </div>

      <ShopFilters value={filters} onChange={setFilters} products={products} searchPlaceholder="Documento o proveedor" />

      {summary && <Totals items={[['Compras', String(summary.purchases)], ['Unidades', String(summary.units)], ['Total invertido', formatMoney(summary.total_cost_cents)]]} />}

      {list.loading ? (
        <LoadingRows />
      ) : list.items.length === 0 ? (
        <EmptyState text={hasFilters(filters) ? 'No hay compras con estos filtros.' : 'Todavía no hay compras registradas.'} />
      ) : (
        <ScrollBox ref={setBox} label="Lista de compras">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="sticky top-0 bg-ink">
              <tr className="border-b border-bone/10 text-left font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40">
                <th className="px-3 py-2">Fecha</th>
                <th className="py-2 pr-3">Documento</th>
                <th className="py-2 pr-3">Proveedor</th>
                <th className="py-2 pr-3">Productos</th>
                <th className="py-2 pr-3">Total</th>
                <th className="py-2 pr-3">Archivo</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((purchase) => (
                <tr key={purchase.id} className="border-b border-bone/5 align-top">
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-[10px] text-bone/50">{formatDate(purchase.purchased_at)}</td>
                  <td className="py-2 pr-3 font-mono text-[11px]">{purchase.document_number}</td>
                  <td className="py-2 pr-3 text-xs text-bone/60">{purchase.supplier || '—'}</td>
                  <td className="py-2 pr-3 text-xs text-bone/70">
                    {purchase.items.map((item) => (
                      <div key={item.id}>
                        {item.product_name ?? `#${item.product_id}`} <span className="font-mono text-[10px] text-emerald-300">+{item.quantity}</span>
                      </div>
                    ))}
                  </td>
                  <td className="py-2 pr-3 font-mono text-[10px] text-bone/60">{formatMoney(purchase.total_cost_cents)}</td>
                  <td className="py-2 pr-3">
                    {purchase.has_document ? (
                      <button type="button" onClick={() => void downloadDocument(purchase)} className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.12em] text-brass hover:underline">
                        <DocumentArrowDownIcon className="h-3.5 w-3.5" />
                        Ver
                      </button>
                    ) : (
                      <span className="text-xs text-bone/30">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <LoadMore hasMore={list.hasMore} loading={list.loadingMore} onLoad={() => void list.loadMore()} root={box} total={list.total} shown={list.items.length} />
        </ScrollBox>
      )}

      {open && (
        <Modal title="Registrar compra" subtitle="Tienda · Compras" onClose={() => setOpen(false)}>
          <PurchaseForm
            products={products}
            onCancel={() => setOpen(false)}
            onSaved={async (alerts) => {
              setOpen(false)
              await Promise.all([list.reload(), onSaved(alerts)])
            }}
          />
        </Modal>
      )}
    </div>
  )
}

function PurchaseForm({ products, onCancel, onSaved }: { products: AdminProduct[]; onCancel: () => void; onSaved: (alerts: PriceAlert[]) => Promise<void> }) {
  const { toast } = useToast()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [documentNumber, setDocumentNumber] = useState('')
  const [supplier, setSupplier] = useState('')
  const [purchasedAt, setPurchasedAt] = useState(todayISO())
  const [note, setNote] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [lines, setLines] = useState<PurchaseLine[]>([{ ...emptyLine }])

  const selectable = products.filter((product) => product.availability !== 'archived')

  const setLine = (index: number, patch: Partial<PurchaseLine>) =>
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)))

  const pickProduct = (index: number, productId: string) => {
    const product = selectable.find((p) => String(p.id) === productId)
    setLine(index, {
      product_id: productId,
      unit_cost: product && product.cost_cents ? (product.cost_cents / 100).toFixed(2) : '',
    })
  }

  const total = lines.reduce((sum, line) => sum + Math.round(Number(line.unit_cost || 0) * 100) * (Number(line.quantity) || 0), 0)
  const units = lines.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const filled = lines.filter((line) => line.product_id)
    if (filled.length === 0) {
      setError('Agregá al menos un producto a la compra.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const result = await api.admin.createPurchase({
        document_number: documentNumber.trim(),
        supplier: supplier.trim() || undefined,
        purchased_at: purchasedAt,
        note: note.trim() || undefined,
        document: file,
        items: filled.map((line) => ({
          product_id: Number(line.product_id),
          quantity: Number(line.quantity) || 0,
          unit_cost_cents: line.unit_cost !== '' ? Math.round(Number(line.unit_cost) * 100) : undefined,
        })),
      })
      toast(result.message, result.price_alerts.length > 0 ? 'error' : 'success')
      await onSaved(result.price_alerts)
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos registrar la compra.'
      setError(message)
      toast(message, 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="No. de documento (factura)" value={documentNumber} onChange={setDocumentNumber} required />
        <Field label="Proveedor" value={supplier} onChange={setSupplier} />
        <Field label="Fecha de compra" type="date" value={purchasedAt} onChange={setPurchasedAt} required />
      </div>

      <label className="mt-4 block">
        <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Documento de compra (PDF o foto, opcional)</span>
        <input
          type="file"
          accept="application/pdf,image/jpeg,image/png,image/webp"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          className="block w-full text-xs text-bone/60 file:mr-3 file:border file:border-bone/20 file:bg-transparent file:px-3 file:py-1.5 file:font-mono file:text-[9px] file:uppercase file:tracking-[0.12em] file:text-bone/70"
        />
      </label>

      <div className="mt-5 space-y-3">
        <div className="hidden gap-3 font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40 sm:grid sm:grid-cols-[1fr_90px_120px_32px]">
          <span>Producto</span>
          <span>Cantidad</span>
          <span>Costo unit. (Q)</span>
          <span />
        </div>
        {lines.map((line, index) => {
          const product = selectable.find((p) => String(p.id) === line.product_id)
          const cost = line.unit_cost !== '' ? Math.round(Number(line.unit_cost) * 100) : product?.cost_cents ?? 0
          const losing = !!product && cost > 0 && cost >= product.price_cents
          return (
            <div key={index}>
              <div className="grid gap-3 sm:grid-cols-[1fr_90px_120px_32px] sm:items-center">
                <select value={line.product_id} onChange={(event) => pickProduct(index, event.target.value)} className="field-light" required aria-label="Producto">
                  <option value="">Seleccionar producto…</option>
                  {selectable.map((p) => (
                    <option key={p.id} value={p.id} disabled={lines.some((l, i) => i !== index && l.product_id === String(p.id))}>
                      {p.name} (stock {p.stock})
                    </option>
                  ))}
                </select>
                <input type="number" min={1} value={line.quantity} onChange={(event) => setLine(index, { quantity: event.target.value })} className="field-light" aria-label="Cantidad" required />
                <input type="number" min={0} step="0.01" value={line.unit_cost} onChange={(event) => setLine(index, { unit_cost: event.target.value })} className="field-light" aria-label="Costo unitario" placeholder="Costo actual" />
                <button
                  type="button"
                  onClick={() => setLines((current) => (current.length > 1 ? current.filter((_, i) => i !== index) : current))}
                  disabled={lines.length === 1}
                  className="flex h-9 items-center justify-center text-bone/40 hover:text-red-200 disabled:opacity-30"
                  aria-label="Quitar línea"
                >
                  <TrashIcon className="h-4 w-4" />
                </button>
              </div>
              {losing && product && (
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-red-300">
                  <ExclamationTriangleIcon className="h-3.5 w-3.5 shrink-0" />
                  El costo ({formatMoney(cost)}) iguala o supera el precio de venta ({formatMoney(product.price_cents)}). Después de guardar te vamos a pedir que modifiques el precio.
                </p>
              )}
            </div>
          )
        })}
        <button
          type="button"
          onClick={() => setLines((current) => [...current, { ...emptyLine }])}
          disabled={lines.length >= selectable.length}
          className="inline-flex items-center gap-1.5 border border-bone/20 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/60 transition-colors hover:border-bone hover:text-bone disabled:opacity-40"
        >
          <PlusIcon className="h-3.5 w-3.5" />
          Agregar producto
        </button>
      </div>

      <div className="mt-4">
        <TextArea label="Nota" value={note} onChange={setNote} rows={2} />
      </div>

      <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.12em] text-bone/50">
        {units} unidad(es) · total {formatMoney(total)}
      </p>

      {/* Pegado al pie de la ventana: en celular el formulario es largo. */}
      <div className="sticky -bottom-5 -mx-5 -mb-5 mt-2 border-t border-bone/10 bg-ink px-5 pb-5">
        <FormActions error={error} saving={saving} onCancel={onCancel} />
      </div>
    </form>
  )
}

function ShopSwitch({ shop, switching, onChange }: { shop: ShopState | null; switching: boolean; onChange: (enabled: boolean) => void }) {
  if (!shop) return null

  const status = !shop.enabled
    ? { tone: 'text-red-200/70', text: 'Deshabilitada: no aparece en el sitio (menú, inicio, /tienda) y no recibe pedidos.' }
    : shop.available
      ? { tone: 'text-emerald-300', text: `Visible en el sitio · ${shop.visible_products} producto(s) publicados.` }
      : { tone: 'text-amber-300', text: 'Habilitada, pero oculta al público: no hay productos publicados.' }

  return (
    <section className="flex flex-wrap items-center justify-between gap-4 border border-bone/15 bg-white/[0.02] p-5">
      <div className="min-w-0">
        <p className="font-display text-base font-extrabold tracking-tight">Tienda en línea</p>
        <p className={`mt-1 font-mono text-[10px] uppercase tracking-[0.12em] ${status.tone}`}>{status.text}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={shop.enabled}
        disabled={switching}
        onClick={() => onChange(!shop.enabled)}
        className={`inline-flex items-center gap-3 border px-3 py-2 font-mono text-[9px] uppercase tracking-[0.14em] transition-colors disabled:opacity-40 ${
          shop.enabled ? 'border-emerald-400/40 text-emerald-300 hover:border-emerald-300' : 'border-bone/20 text-bone/60 hover:border-bone hover:text-bone'
        }`}
      >
        <span className={`relative h-4 w-7 rounded-full transition-colors ${shop.enabled ? 'bg-emerald-400/70' : 'bg-bone/20'}`}>
          <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-bone transition-all ${shop.enabled ? 'left-3.5' : 'left-0.5'}`} />
        </span>
        {switching ? 'Guardando…' : shop.enabled ? 'Habilitada' : 'Deshabilitada'}
      </button>
    </section>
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
    <form onSubmit={submit}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre" value={draft.name} onChange={(value) => set({ name: value })} required />
        <Field label="SKU" value={draft.sku} onChange={(value) => set({ sku: value })} />
        <Field label="Categoría" value={draft.category} onChange={(value) => set({ category: value })} required />
        <Field label="Proveedor" value={draft.supplier} onChange={(value) => set({ supplier: value })} />
        <div>
          <Field label="Precio venta (Q)" type="number" value={draft.price} onChange={(value) => set({ price: value })} min={0} step="0.01" required />
          {Number(draft.cost) > 0 && Number(draft.price) <= Number(draft.cost) && (
            <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-red-300">
              <ExclamationTriangleIcon className="h-3.5 w-3.5 shrink-0" />
              El precio no cubre el costo (Q{Number(draft.cost).toFixed(2)}). Subilo para no vender con pérdida.
            </p>
          )}
        </div>
        <Field label="Costo (Q)" type="number" value={draft.cost} onChange={(value) => set({ cost: value })} min={0} step="0.01" />
        <div className="block">
          <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Stock</span>
          <p className="border border-bone/10 bg-white/[0.02] px-3 py-2 font-mono text-sm text-bone/70">{initial ? initial.stock : 0}</p>
          <p className="mt-1 text-[10px] text-bone/35">Solo cambia con Compras (suma) y ventas (descuenta).</p>
        </div>
        <Field label="Stock mínimo" type="number" value={draft.reorder_point} onChange={(value) => set({ reorder_point: value })} min={0} hint={'Al llegar a esta cantidad se marca "Stock bajo" para reponer.'} />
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

      {/* Pegado al pie de la ventana: en celular el formulario es largo. */}
      <div className="sticky -bottom-5 -mx-5 -mb-5 mt-2 border-t border-bone/10 bg-ink px-5 pb-5">
        <FormActions error={error} saving={saving} onCancel={onCancel} />
      </div>
    </form>
  )
}

/** Por defecto se ve el mes en curso, para no cargar todo el historial de una vez. */
const monthFilters = (): ShopListFilters => {
  const today = todayISO()
  return { date_from: `${today.slice(0, 8)}01`, date_to: today, product_id: '', q: '', payment_method: '' }
}

/** ¿Hay algo distinto del mes en curso? */
const hasFilters = (filters: ShopListFilters) => {
  const base = monthFilters()
  return (Object.keys(base) as (keyof ShopListFilters)[]).some((key) => (filters[key] ?? '') !== (base[key] ?? ''))
}

/** Devuelve `value` recién cuando dejó de cambiar `delay` ms (para no consultar en cada tecla). */
function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(id)
  }, [value, delay])
  return debounced
}

/**
 * Filtros de Compras y Ventas: la búsqueda queda siempre a la vista; período, producto y medio de
 * pago se abren con "Filtros" (con la cantidad de cambios respecto del mes en curso).
 */
function ShopFilters({
  value,
  onChange,
  products,
  searchPlaceholder,
  withPayment = false,
}: {
  value: ShopListFilters
  onChange: (value: ShopListFilters) => void
  products: AdminProduct[]
  searchPlaceholder: string
  withPayment?: boolean
}) {
  const [open, setOpen] = useState(false)
  const set = (key: keyof ShopListFilters) => (next: string) => onChange({ ...value, [key]: next })
  const label = 'mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40'
  const sorted = [...products].sort((a, b) => a.name.localeCompare(b.name, 'es'))
  const base = monthFilters()
  const changed = (['date_from', 'date_to', 'product_id', 'payment_method'] as const).filter((k) => (value[k] ?? '') !== (base[k] ?? '')).length
  const period = !value.date_from && !value.date_to ? 'Todo el historial' : `${value.date_from ? formatDate(value.date_from) : '…'} → ${value.date_to ? formatDate(value.date_to) : '…'}`

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <label className="relative block flex-1">
          <span className="sr-only">Buscar</span>
          <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-bone/35" />
          <input type="search" value={value.q ?? ''} onChange={(e) => set('q')(e.target.value)} placeholder={searchPlaceholder} maxLength={100} className="field-light pl-9" />
        </label>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className={`inline-flex shrink-0 items-center gap-2 border px-3 font-mono text-[9px] uppercase tracking-[0.12em] transition-colors ${open || changed ? 'border-brass/60 text-brass' : 'border-bone/20 text-bone/60 hover:border-bone/40'}`}
        >
          <AdjustmentsHorizontalIcon className="h-4 w-4" />
          <span className="hidden sm:inline">Filtros</span>
          {changed > 0 && <span>{changed}</span>}
        </button>
      </div>
      <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-bone/35">Período: {period}</p>

      {open && (
        <div className={`grid gap-3 border border-bone/10 p-4 sm:grid-cols-2 ${withPayment ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
          <label className="block">
            <span className={label}>Desde</span>
            <DateInput value={value.date_from ?? ''} max={value.date_to || undefined} onChange={set('date_from')} className="field-light py-1.5 text-xs" />
          </label>
          <label className="block">
            <span className={label}>Hasta</span>
            <DateInput value={value.date_to ?? ''} min={value.date_from || undefined} onChange={set('date_to')} className="field-light py-1.5 text-xs" />
          </label>
          <label className="block">
            <span className={label}>Producto</span>
            <select value={value.product_id ?? ''} onChange={(e) => set('product_id')(e.target.value)} className="field-light py-1.5 text-xs">
              <option value="">Todos</option>
              {sorted.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}
                  {product.availability === 'archived' ? ' (archivado)' : ''}
                </option>
              ))}
            </select>
          </label>
          {withPayment && (
            <label className="block">
              <span className={label}>Medio de pago</span>
              <select value={value.payment_method ?? ''} onChange={(e) => set('payment_method')(e.target.value)} className="field-light py-1.5 text-xs">
                <option value="">Todos</option>
                {Object.entries(cashMethodLabels).map(([key, text]) => (
                  <option key={key} value={key}>{text}</option>
                ))}
              </select>
            </label>
          )}
          <div className="flex items-end gap-2">
            <button type="button" onClick={() => onChange({ ...monthFilters(), q: value.q })} disabled={!changed} className="btn-outline-light w-full py-1.5 text-[9px] disabled:opacity-40">
              Este mes
            </button>
            <button type="button" onClick={() => onChange({ ...value, date_from: '', date_to: '' })} disabled={!value.date_from && !value.date_to} className="btn-outline-light w-full py-1.5 text-[9px] disabled:opacity-40">
              Todo
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function Totals({ items }: { items: [string, string][] }) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      {items.map(([label, value]) => (
        <div key={label} className="border border-bone/15 p-3 sm:p-4">
          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">{label}</p>
          <p className="mt-1.5 font-display text-lg font-extrabold sm:text-2xl">{value}</p>
        </div>
      ))}
    </div>
  )
}
