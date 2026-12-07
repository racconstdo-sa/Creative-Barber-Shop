import { lazy, Suspense } from 'react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowTopRightOnSquareIcon, BanknotesIcon, BuildingStorefrontIcon, CalendarDaysIcon, ChartBarIcon, ClipboardDocumentListIcon, GiftIcon, PhotoIcon, ScissorsIcon, ShieldCheckIcon, ShoppingBagIcon, StarIcon, TicketIcon, MegaphoneIcon, DocumentTextIcon, TableCellsIcon, UserCircleIcon, UserGroupIcon, UsersIcon, BellIcon, TagIcon } from '@heroicons/react/24/outline'
import { AuthForm } from '../components/AuthForm'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { LoadingRows, ScrollEdgeButtons } from './admin/ui'
import { AdminSearch } from './admin/AdminSearch'
import type { SearchFocus } from './admin/AdminSearch'
import type { AdminSearchGroup, AdminSearchItem } from '../types'
import { AdminNav, type NavGroup } from './admin/AdminNav'

const BrandTab = lazy(() => import('./admin/BrandTab').then((m) => ({ default: m.BrandTab })))
const ServicesTab = lazy(() => import('./admin/ServicesTab').then((m) => ({ default: m.ServicesTab })))
const TeamTab = lazy(() => import('./admin/TeamTab').then((m) => ({ default: m.TeamTab })))
const GalleryTab = lazy(() => import('./admin/GalleryTab').then((m) => ({ default: m.GalleryTab })))
const ShopTab = lazy(() => import('./admin/ShopTab').then((m) => ({ default: m.ShopTab })))
const ContentTab = lazy(() => import('./admin/ContentTab').then((m) => ({ default: m.ContentTab })))
const CouponsTab = lazy(() => import('./admin/CouponsTab').then((m) => ({ default: m.CouponsTab })))
const RewardsTab = lazy(() => import('./admin/RewardsTab').then((m) => ({ default: m.RewardsTab })))
const OrdersTab = lazy(() => import('./admin/OrdersTab').then((m) => ({ default: m.OrdersTab })))
const DashboardTab = lazy(() => import('./admin/DashboardTab').then((m) => ({ default: m.DashboardTab })))
const AppointmentsTab = lazy(() => import('./admin/AppointmentsTab').then((m) => ({ default: m.AppointmentsTab })))
const ClientsTab = lazy(() => import('./admin/ClientsTab').then((m) => ({ default: m.ClientsTab })))
const AuditTab = lazy(() => import('./admin/AuditTab').then((m) => ({ default: m.AuditTab })))
const NotificationsTab = lazy(() => import('./admin/NotificationsTab').then((m) => ({ default: m.NotificationsTab })))
const UsersTab = lazy(() => import('./admin/UsersTab').then((m) => ({ default: m.UsersTab })))
const ReportsTab = lazy(() => import('./admin/ReportsTab').then((m) => ({ default: m.ReportsTab })))
const CashTab = lazy(() => import('./admin/CashTab').then((m) => ({ default: m.CashTab })))
const ReviewsTab = lazy(() => import('./admin/ReviewsTab').then((m) => ({ default: m.ReviewsTab })))
const PrepaidTab = lazy(() => import('./admin/PrepaidTab').then((m) => ({ default: m.PrepaidTab })))
const CampaignsTab = lazy(() => import('./admin/CampaignsTab').then((m) => ({ default: m.CampaignsTab })))

type Tab = 'dashboard' | 'cash' | 'prepaid' | 'appointments' | 'clients' | 'orders' | 'reports' | 'audit' | 'notifications' | 'users' | 'coupons' | 'campaigns' | 'rewards' | 'reviews' | 'shop' | 'services' | 'team' | 'gallery' | 'brand' | 'content'

// Menú agrupado por categorías; cada una se despliega en AdminNav.
const navGroups: NavGroup<Tab>[] = [
  {
    label: 'Operación',
    items: [
      { key: 'dashboard', label: 'Resumen', hint: 'KPIs y alertas', icon: ChartBarIcon },
      { key: 'cash', label: 'Caja', hint: 'Cobros y cierre del día', icon: BanknotesIcon },
      { key: 'appointments', label: 'Citas', hint: 'Agenda y estados', icon: CalendarDaysIcon },
      { key: 'orders', label: 'Pedidos', hint: 'Retiros en studio', icon: ClipboardDocumentListIcon },
      { key: 'prepaid', label: 'Paquetes y regalos', hint: 'Prepagos y gift cards', icon: TicketIcon },
    ],
  },
  {
    label: 'Clientes',
    items: [
      { key: 'clients', label: 'Clientes', hint: 'Historial y puntos', icon: UserCircleIcon },
      { key: 'rewards', label: 'Premios', hint: 'Programa de puntos', icon: GiftIcon },
      { key: 'reviews', label: 'Reseñas', hint: 'Opiniones de clientes', icon: StarIcon },
      { key: 'coupons', label: 'Cupones', hint: 'Promos y descuentos', icon: TagIcon },
      { key: 'campaigns', label: 'Campañas', hint: 'Mensajes a clientes', icon: MegaphoneIcon },
    ],
  },
  {
    label: 'Sitio web',
    items: [
      { key: 'services', label: 'Servicios', hint: 'Carta y precios', icon: ScissorsIcon },
      { key: 'shop', label: 'Tienda', hint: 'Productos y stock', icon: ShoppingBagIcon },
      { key: 'team', label: 'Equipo', hint: 'Barberos y horarios', icon: UserGroupIcon },
      { key: 'gallery', label: 'Galería', hint: 'Fotos del studio', icon: PhotoIcon },
      { key: 'brand', label: 'Marca y contacto', hint: 'Nombre, textos y datos', icon: BuildingStorefrontIcon },
      { key: 'content', label: 'Contenido', hint: 'Legales y avisos', icon: DocumentTextIcon },
    ],
  },
  {
    label: 'Gestión',
    items: [
      { key: 'reports', label: 'Reportes', hint: 'Caja y período', icon: TableCellsIcon },
      { key: 'notifications', label: 'Notificaciones', hint: 'Recordatorios y eventos', icon: BellIcon },
      { key: 'users', label: 'Usuarios', hint: 'Roles y accesos', icon: UsersIcon },
      { key: 'audit', label: 'Bitácora', hint: 'Cambios y control', icon: ShieldCheckIcon },
    ],
  },
]

const tabPermissions: Record<Tab, string | string[]> = {
  dashboard: 'dashboard.view',
  cash: 'cash.manage',
  prepaid: 'cash.manage',
  appointments: 'appointments.manage',
  clients: 'clients.view',
  orders: 'orders.manage',
  reports: 'reports.view',
  audit: 'audit.view',
  notifications: ['reports.view', 'audit.view'],
  users: 'users.manage',
  coupons: 'coupons.manage',
  campaigns: 'campaigns.manage',
  rewards: 'catalog.manage',
  reviews: 'catalog.manage',
  shop: 'catalog.manage',
  services: 'catalog.manage',
  team: 'catalog.manage',
  gallery: 'catalog.manage',
  brand: 'settings.manage',
  content: 'settings.manage',
}

export function Admin() {
  const { user, loading, logout } = useAuth()
  const { site } = useSettings()
  const [tab, setTab] = useState<Tab>('dashboard')
  // Producto a abrir en Tienda (p. ej. desde la alerta de precio del Dashboard).
  const [shopFocus, setShopFocus] = useState<number | null>(null)
  // Resultado elegido en el buscador global, para que la pestaña lo abra.
  const [searchFocus, setSearchFocus] = useState<SearchFocus | null>(null)
  const perms = user?.permissions ?? (user?.role === 'admin' ? ['*'] : [])
  const can = (p: string | string[]) => perms.includes('*') || (Array.isArray(p) ? p.some((x) => perms.includes(x)) : perms.includes(p))
  // Solo las secciones que el usuario puede abrir; las categorías vacías no se muestran.
  const visibleGroups = navGroups
    .map((g) => ({ ...g, items: g.items.filter((t) => can(tabPermissions[t.key])) }))
    .filter((g) => g.items.length > 0)
  const visibleTabs = visibleGroups.flatMap((g) => g.items)
  const activeTab = visibleTabs.some((t) => t.key === tab) ? tab : (visibleTabs[0]?.key ?? 'dashboard')

  const openSearchResult = (group: AdminSearchGroup, item: AdminSearchItem | null, query: string) => {
    const target = navGroups.flatMap((g) => g.items).find((t) => t.key === group.tab)?.key
    if (!target) return
    setTab(target)
    if (group.type === 'products' && item) {
      setShopFocus(item.id)
      return
    }
    // Sin item = "Ver todos": la pestaña filtra su lista con el mismo texto.
    setSearchFocus({
      type: group.type,
      id: item?.id,
      code: item?.code,
      q: item ? (group.type === 'users' ? item.email : undefined) : query,
      key: Date.now(),
    })
  }
  const focusFor = (type: SearchFocus['type']) => (searchFocus?.type === type ? searchFocus : null)

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink">
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-bone/40">Cargando administración…</p>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-ink pb-20 pt-28 text-bone">
        <div className="container-x max-w-md">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-brass">Administración</p>
          <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight">Entrá con tu cuenta.</h1>
          <p className="mt-3 text-sm leading-relaxed text-bone/50">
            Esta sección es solo para administración. Desde acá se cambia el nombre de la barbería, los
            servicios, el equipo, la galería y la tienda.
          </p>

          <div className="mt-6 bg-bone p-6 text-ink">
            <AuthForm allowRegister={false} />
          </div>

          <Link to="/" className="mt-6 inline-block font-mono text-[10px] uppercase tracking-[0.16em] text-bone/40 hover:text-bone">
            ← Volver al sitio
          </Link>
        </div>
      </div>
    )
  }

  const canAccessAdmin = user.role === 'admin' || user.role === 'receptionist' || (user.permissions ?? []).length > 0
  if (!canAccessAdmin) {
    return (
      <div className="min-h-screen bg-ink pb-20 pt-28 text-bone">
        <div className="container-x max-w-md">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-brass">Administración</p>
          <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight">Esta silla no es tuya.</h1>
          <p className="mt-3 text-sm leading-relaxed text-bone/50">
            Entraste con la cuenta <strong className="text-bone/80">{user.email}</strong>. No tenés permisos para abrir esta sección.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" onClick={() => void logout()} className="btn-brass">
              Cerrar sesión
            </button>
            <Link to="/panel" className="btn-outline-light">
              Ir al panel del equipo
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-ink pb-20 pt-24 text-bone">
      <div className="container-x">
        <div className="flex flex-col gap-6 border-b border-bone/15 pb-8 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-brass">Administración · {site.name}</p>
            <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight sm:text-5xl">
              Configuración
              <span className="ml-3 inline-block font-script text-[0.55em] font-normal tracking-normal text-brass">
                del sitio
              </span>
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-bone/50">
              Lo que edites acá se refleja en el sitio público. Los cambios de servicios, equipo y tienda se
              publican al guardar.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-2 border border-bone/20 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-bone/60 transition-colors hover:border-bone hover:text-bone"
            >
              <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />
              Ver sitio
            </Link>
            <Link
              to="/panel"
              className="inline-flex items-center gap-2 border border-bone/20 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-bone/60 transition-colors hover:border-bone hover:text-bone"
            >
              Panel del día
            </Link>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-2 border border-bone/20 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-bone/60 transition-colors hover:border-bone hover:text-bone"
            >
              Cerrar sesión
            </button>
          </div>
        </div>

        <div className="mt-8">
          <AdminSearch onSelect={openSearchResult} />
        </div>

        <div className="mt-8 grid gap-8 lg:grid-cols-[240px_1fr]">
          <AdminNav groups={visibleGroups} active={activeTab} onSelect={setTab} />

          <div className="min-w-0">
            <Suspense fallback={<LoadingRows />}>
            {activeTab === 'dashboard' && (
              <DashboardTab
                onEditProduct={can(tabPermissions.shop) ? (id) => { setShopFocus(id); setTab('shop') } : undefined}
              />
            )}
            {activeTab === 'cash' && <CashTab />}
            {activeTab === 'prepaid' && <PrepaidTab />}
            {activeTab === 'appointments' && <AppointmentsTab focus={focusFor('appointments')} />}
            {activeTab === 'clients' && <ClientsTab focus={focusFor('clients')} />}
            {activeTab === 'orders' && <OrdersTab focus={focusFor('orders')} />}
            {activeTab === 'reports' && <ReportsTab />}
            {activeTab === 'audit' && <AuditTab />}
            {activeTab === 'notifications' && <NotificationsTab canConfigure={can('settings.manage')} />}
            {activeTab === 'users' && <UsersTab focus={focusFor('users')} />}
            {activeTab === 'coupons' && <CouponsTab />}
            {activeTab === 'campaigns' && <CampaignsTab />}
            {activeTab === 'rewards' && <RewardsTab />}
            {activeTab === 'reviews' && <ReviewsTab />}
            {activeTab === 'shop' && <ShopTab focusProductId={shopFocus} onFocusHandled={() => setShopFocus(null)} />}
            {activeTab === 'services' && <ServicesTab focus={focusFor('services')} />}
            {activeTab === 'team' && <TeamTab />}
            {activeTab === 'gallery' && <GalleryTab />}
            {activeTab === 'brand' && <BrandTab />}
            {activeTab === 'content' && <ContentTab />}
            </Suspense>
          </div>
        </div>
      </div>
      <ScrollEdgeButtons />
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Marca y contacto                                                    */
/* ------------------------------------------------------------------ */
