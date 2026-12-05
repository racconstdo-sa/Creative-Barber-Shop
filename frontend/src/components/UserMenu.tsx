import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { canAccessAdmin, canUseBarberPanel, isStaff } from '../lib/permissions'

/**
 * Icono de cuenta del encabezado. Para clientes (o sin sesión) es un enlace directo a /cuenta;
 * para barberos y administración despliega un menú con su cuenta, el panel del día y el admin.
 */
export function UserMenu({ className = '' }: { className?: string }) {
  const { user, logout } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuId = useId()

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const iconClass = 'h-10 w-10 items-center justify-center transition-opacity hover:opacity-60'

  if (!user || !isStaff(user)) {
    return (
      <Link to="/cuenta" className={`${iconClass} ${className}`} aria-label="Mi cuenta">
        <UserIcon />
      </Link>
    )
  }

  const items = [
    { to: '/cuenta', label: 'Mi cuenta', hint: 'Turnos, puntos y pedidos' },
    ...(canUseBarberPanel(user) ? [{ to: '/panel', label: 'Panel del día', hint: 'Agenda y QR' }] : []),
    ...(canAccessAdmin(user) ? [{ to: '/admin', label: 'Administración', hint: 'Dashboard y configuración' }] : []),
  ]

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        className={`inline-flex ${iconClass}`}
        aria-label="Menú de cuenta"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={menuId}
      >
        <UserIcon />
        <span aria-hidden className="absolute bottom-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-brass" />
      </button>

      {open && (
        <div
          id={menuId}
          className="absolute right-0 top-full z-50 mt-2 w-64 border border-ink/10 bg-bone text-ink shadow-xl"
        >
          <div className="border-b border-ink/10 px-4 py-3">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="truncate text-xs text-ink/50">{user.email}</p>
          </div>
          <nav aria-label="Cuenta">
            <ul className="py-1">
              {items.map((item) => {
                const current = pathname === item.to
                return (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      aria-current={current ? 'page' : undefined}
                      className={`block px-4 py-2.5 transition-colors hover:bg-ink/5 focus-visible:bg-ink/5 ${current ? 'text-brass' : ''}`}
                    >
                      <span className="block font-mono text-[10px] uppercase tracking-[0.18em]">{item.label}</span>
                      <span className="mt-0.5 block text-xs text-ink/50">{item.hint}</span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </nav>
          <div className="border-t border-ink/10 py-1">
            {(pathname === '/panel' || pathname === '/admin') && (
              <Link
                to="/"
                className="block px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.18em] transition-colors hover:bg-ink/5 focus-visible:bg-ink/5"
              >
                Ver sitio
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                void logout().then(() => navigate('/'))
              }}
              className="block w-full px-4 py-2.5 text-left font-mono text-[10px] uppercase tracking-[0.18em] text-ink/60 transition-colors hover:bg-ink/5 hover:text-ink focus-visible:bg-ink/5"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function UserIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.4} className="h-5 w-5" aria-hidden>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M4.5 20c1.4-3.7 4.1-5.5 7.5-5.5s6.1 1.8 7.5 5.5" strokeLinecap="round" />
    </svg>
  )
}
