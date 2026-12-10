import { Suspense, lazy, useEffect } from 'react'
import { PageTitle } from './components/PageTitle'
import type { ComponentType, ReactNode } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { Layout } from './components/Layout'
import { Home } from './pages/Home'
import { NotFound } from './pages/NotFound'

// El inicio se carga de entrada; el resto de las páginas se descarga al visitarlas,
// así quien entra al sitio no baja el código del panel ni del admin.
function page<K extends string>(loader: () => Promise<Record<K, ComponentType>>, name: K) {
  return lazy(() => loader().then((module) => ({ default: module[name] })))
}

const Services = page(() => import('./pages/Services'), 'Services')
const Gallery = page(() => import('./pages/Gallery'), 'Gallery')
const Team = page(() => import('./pages/Team'), 'Team')
const Book = page(() => import('./pages/Book'), 'Book')
const Shop = page(() => import('./pages/Shop'), 'Shop')
const Cart = page(() => import('./pages/Cart'), 'Cart')
const OrderReceipt = page(() => import('./pages/OrderReceipt'), 'OrderReceipt')
const Account = page(() => import('./pages/Account'), 'Account')
const ResetPassword = page(() => import('./pages/ResetPassword'), 'ResetPassword')
const Review = page(() => import('./pages/Review'), 'Review')
const ManageAppointment = page(() => import('./pages/ManageAppointment'), 'ManageAppointment')
const Panel = page(() => import('./pages/Panel'), 'Panel')
const Admin = page(() => import('./pages/Admin'), 'Admin')
const Contact = page(() => import('./pages/Contact'), 'Contact')
const Legal = page(() => import('./pages/Legal'), 'Legal')
const GoogleCallback = page(() => import('./pages/GoogleCallback'), 'GoogleCallback')

function ScrollToTop() {
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return null
}

function PageLoading() {
  return (
    <div className="flex min-h-[70vh] items-center justify-center bg-ink">
      <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-bone/40">Cargando…</p>
    </div>
  )
}

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PageLoading />}>{children}</Suspense>
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <PageTitle />
      <Routes>
        {/* Vuelta del inicio de sesión con Google (ventana aparte, sin el encabezado del sitio). */}
        <Route path="/auth/google" element={<Lazy><GoogleCallback /></Lazy>} />
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="/servicios" element={<Lazy><Services /></Lazy>} />
          <Route path="/galeria" element={<Lazy><Gallery /></Lazy>} />
          <Route path="/equipo" element={<Lazy><Team /></Lazy>} />
          <Route path="/reservar" element={<Lazy><Book /></Lazy>} />
          <Route path="/tienda" element={<Lazy><Shop /></Lazy>} />
          <Route path="/carrito" element={<Lazy><Cart /></Lazy>} />
          <Route path="/pedido/:code" element={<Lazy><OrderReceipt /></Lazy>} />
          <Route path="/cuenta" element={<Lazy><Account /></Lazy>} />
          <Route path="/restablecer" element={<Lazy><ResetPassword /></Lazy>} />
          <Route path="/resena/:token" element={<Lazy><Review /></Lazy>} />
          <Route path="/turno/:token" element={<Lazy><ManageAppointment /></Lazy>} />
          <Route path="/aviso-legal" element={<Lazy><Legal /></Lazy>} />
          <Route path="/privacidad" element={<Lazy><Legal /></Lazy>} />
          <Route path="/terminos-puntos" element={<Lazy><Legal /></Lazy>} />
          <Route path="/contacto" element={<Lazy><Contact /></Lazy>} />
          <Route path="/panel" element={<Lazy><Panel /></Lazy>} />
          <Route path="/admin" element={<Lazy><Admin /></Lazy>} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </>
  )
}
