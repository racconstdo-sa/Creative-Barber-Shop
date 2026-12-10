import { useEffect, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { useSettings } from '../context/SettingsContext'
import { canAccessAdmin, canUseBarberPanel } from '../lib/permissions'
import { Logo } from './Logo'
import { CartDrawer } from './CartDrawer'
import { UserMenu } from './UserMenu'
import { waLink, fillTokens } from '../data/site'

const navItems = [
  { label: 'Servicios', to: '/servicios' },
  { label: 'Galería', to: '/galeria' },
  { label: 'Equipo', to: '/equipo' },
  { label: 'Tienda', to: '/tienda' },
]

/** Panel del barbero y administración: el encabezado queda solo con el logo y el menú de cuenta. */
function isStaffArea(pathname: string) {
  return pathname === '/panel' || pathname === '/admin'
}

export function Layout() {
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
      <CartDrawer />
    </div>
  )
}

function Header() {
  const { pathname } = useLocation()
  const { count, isOpen: cartOpen, openCart } = useCart()
  const { site } = useSettings()
  const { user } = useAuth()
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  const [noticeDismissed, setNoticeDismissed] = useState(() => sessionStorage.getItem('cn-notice-dismissed') === site.announcement.text)

  const isHome = pathname === '/'
  const staffArea = isStaffArea(pathname)
  // Accesos del equipo en el menú móvil (en escritorio están en el menú del icono de cuenta).
  const staffLinks = user
    ? [
        ...(canUseBarberPanel(user) ? [{ label: 'Panel del día', to: '/panel' }] : []),
        ...(canAccessAdmin(user) ? [{ label: 'Administración', to: '/admin' }] : []),
      ]
    : []
  // "Tienda" y el carrito solo aparecen si la tienda está habilitada y tiene productos
  // (el carrito se mantiene si ya hay algo adentro, para no perderlo de vista).
  const links = site.shopOpen ? navItems : navItems.filter((item) => item.to !== '/tienda')
  const showCart = site.shopOpen || count > 0
  const solid = scrolled || !isHome
  const showNotice = !staffArea && site.announcement.enabled && !!site.announcement.text.trim() && !noticeDismissed

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 30)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  useEffect(() => {
    // Menú móvil o carrito lateral abiertos: la página de fondo no se desplaza.
    document.body.style.overflow = open || cartOpen ? 'hidden' : ''
    return () => {
      document.body.style.overflow = ''
    }
  }, [open, cartOpen])

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-all duration-500 ease-smooth ${
          solid
            ? 'border-b border-ink/10 bg-bone/95 text-ink backdrop-blur-md'
            : 'border-b border-transparent text-bone'
        }`}
      >
        {showNotice && (
          <div className={`${solid ? 'bg-ink text-bone' : 'bg-brass/90 text-ink'} px-4 py-2 text-center text-[11px]`}>
            <div className="container-x flex items-center justify-center gap-3">
              <span>{fillTokens(site.announcement.text, site)}</span>
              {site.announcement.link_url && site.announcement.link_label && (
                <a href={site.announcement.link_url} className="underline underline-offset-2">{fillTokens(site.announcement.link_label, site)}</a>
              )}
              <button type="button" onClick={() => { sessionStorage.setItem('cn-notice-dismissed', site.announcement.text); setNoticeDismissed(true) }} className="-my-2 ml-1 inline-flex h-10 w-10 shrink-0 items-center justify-center text-base leading-none opacity-70 hover:opacity-100" aria-label="Cerrar aviso">×</button>
            </div>
          </div>
        )}
        <div className={`container-x flex items-center justify-between gap-6 ${solid ? 'py-3' : 'py-5'}`}>
          <Logo light={!solid} />

          {!staffArea && (
          <nav className="hidden items-center gap-7 lg:flex">
            {links.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={`link-underline font-mono text-[10px] uppercase tracking-[0.2em] ${
                  pathname.startsWith(item.to) ? 'text-brass' : ''
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          )}

          <div className="flex items-center gap-2 sm:gap-4">
            {showCart && !staffArea && (
              <button
                type="button"
                onClick={openCart}
                className="relative inline-flex h-10 w-10 items-center justify-center transition-opacity hover:opacity-60"
                aria-label={count > 0 ? `Abrir carrito (${count} ${count === 1 ? 'producto' : 'productos'})` : 'Abrir carrito'}
                aria-haspopup="dialog"
              >
                <BagIcon />
                {count > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brass px-1 font-mono text-[9px] font-medium text-ink">
                    {count}
                  </span>
                )}
              </button>
            )}

            <UserMenu className={staffArea ? 'inline-flex' : 'hidden sm:inline-flex'} />

            {!staffArea && (
              <>
                <Link to="/reservar" className={solid ? 'btn-solid hidden sm:inline-flex' : 'btn-brass hidden sm:inline-flex'}>
                  Reservar
                  <Dot />
                </Link>

                <button
                  type="button"
                  onClick={() => setOpen(true)}
                  className="inline-flex h-10 w-10 items-center justify-center lg:hidden"
                  aria-label="Abrir menú"
                >
                  <span className="flex flex-col gap-1.5">
                    <span className="block h-px w-6 bg-current" />
                    <span className="block h-px w-6 bg-current" />
                    <span className="block h-px w-4 bg-current" />
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <div
        className={`fixed inset-0 z-[60] bg-ink text-bone transition-all duration-500 ease-smooth lg:hidden ${
          open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <div className="container-x flex h-full flex-col py-5">
          <div className="flex items-center justify-between">
            <Logo light />
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="flex h-10 w-10 items-center justify-center text-3xl font-light leading-none"
              aria-label="Cerrar menú"
            >
              ×
            </button>
          </div>

          <nav className="mt-14 flex flex-col">
            {[...links, { label: 'Contacto', to: '/contacto' }, { label: 'Mi cuenta', to: '/cuenta' }, ...staffLinks].map(
              (item, index) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className="group flex items-baseline gap-4 border-b border-bone/12 py-4"
                >
                  <span className="font-mono text-[10px] text-brass">0{index + 1}</span>
                  <span className="font-display text-3xl font-semibold tracking-tight transition-transform duration-300 group-hover:translate-x-2">
                    {item.label}
                  </span>
                </Link>
              ),
            )}
            {showCart && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  openCart()
                }}
                className="group flex items-baseline gap-4 border-b border-bone/12 py-4 text-left"
              >
                <span className="font-mono text-[10px] text-brass">0{links.length + staffLinks.length + 3}</span>
                <span className="font-display text-3xl font-semibold tracking-tight transition-transform duration-300 group-hover:translate-x-2">
                  Carrito{count > 0 ? ` (${count})` : ''}
                </span>
              </button>
            )}
          </nav>

          <div className="mt-auto space-y-5 pt-10">
            <Link to="/reservar" className="btn-brass w-full">
              Reservar cita
              <Dot />
            </Link>
            <div className="space-y-1 font-mono text-[10px] uppercase tracking-[0.18em] text-bone/50">
              <p>{site.address}</p>
              <p>{site.city}</p>
              <a href={`tel:${site.phoneRaw}`} className="text-brass">
                {site.phone}
              </a>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

function Footer() {
  const { pathname } = useLocation()
  const { site } = useSettings()

  if (isStaffArea(pathname)) return null

  return (
    <footer className="bg-ink text-bone">
      <div className="container-x py-16 sm:py-20">
        <div className="flex flex-col gap-10 border-b border-bone/12 pb-14 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="font-script text-[52px] leading-none text-bone sm:text-[72px]">{site.name}</p>
            <p className="mt-4 max-w-md font-display text-xl font-medium leading-snug text-bone/70">
              {site.claim}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link to="/reservar" className="btn-brass">
              Reservar mi corte
              <Dot />
            </Link>
            <a href={`tel:${site.phoneRaw}`} className="btn-outline-light">
              {site.phone}
            </a>
          </div>
        </div>

        <div className="grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="eyebrow text-brass">El studio</p>
            <address className="mt-5 space-y-1 not-italic text-sm leading-relaxed text-bone/60">
              <p>{site.address}</p>
              <p>{site.city}</p>
            </address>
            <div className="mt-5 flex flex-col gap-1.5 text-sm">
              <a href={`tel:${site.phoneRaw}`} className="link-underline w-fit text-bone/80">
                {site.phone}
              </a>
              <a href={`mailto:${site.email}`} className="link-underline w-fit text-bone/80">
                {site.email}
              </a>
              {site.whatsapp && (
                <a
                  href={waLink(site.whatsapp)}
                  target="_blank"
                  rel="noreferrer"
                  className="link-underline w-fit text-brass"
                >
                  WhatsApp directo
                </a>
              )}
            </div>
          </div>

          <div>
            <p className="eyebrow text-brass">Horarios</p>
            <ul className="mt-5 space-y-2">
              {site.hours.map((item) => (
                <li key={item.label} className="flex items-baseline justify-between gap-4 border-b border-bone/8 pb-2 text-sm text-bone/60">
                  <span>{item.label}</span>
                  <span className="font-mono text-[11px] tracking-wide">{item.value}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="eyebrow text-brass">Seguinos</p>
            <div className="mt-5 flex flex-col gap-2 text-sm">
              <Link to="/contacto" className="link-underline w-fit text-bone/80">
                Cómo llegar
              </Link>
              <a href={site.instagram} target="_blank" rel="noreferrer" className="link-underline w-fit text-bone/80">
                {site.instagramHandle}
              </a>
              <Link to="/cuenta" className="link-underline w-fit text-bone/80">
                Programa de puntos
              </Link>
              {site.shopOpen && (
                <Link to="/tienda" className="link-underline w-fit text-bone/80">
                  Tienda del studio
                </Link>
              )}
            </div>
          </div>

          <div>
            <p className="eyebrow text-brass">Lo aburrido</p>
            <div className="mt-5 flex flex-col gap-2 text-sm">
              {[
                ['Aviso legal', '/aviso-legal'],
                ['Privacidad', '/privacidad'],
                ['Términos de puntos', '/terminos-puntos'],
              ].map(([label, to]) => (
                <Link key={to} to={to} className="link-underline w-fit text-bone/50">
                  {label}
                </Link>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-bone/12 pt-8 sm:flex-row sm:items-center sm:justify-between">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-bone/40">
            © {new Date().getFullYear()} {[site.legalName || site.name, site.city].filter(Boolean).join(' · ')}
          </p>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-bone/40">
            Hecho acá, cortado acá. <span className="text-brass">¿Ya te tocó corte?</span>
          </p>
        </div>
      </div>
    </footer>
  )
}

function Dot() {
  return <span aria-hidden className="inline-block h-1.5 w-1.5 rounded-full bg-current" />
}

function BagIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.4} className="h-5 w-5">
      <path d="M6 8h12l1 12H5L6 8Z" strokeLinejoin="round" />
      <path d="M9 8V6a3 3 0 0 1 6 0v2" strokeLinecap="round" />
    </svg>
  )
}
