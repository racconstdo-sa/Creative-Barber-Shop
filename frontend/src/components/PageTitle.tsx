import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useSettings } from '../context/SettingsContext'

/** Nombre de cada sección para la pestaña del navegador ("Reservar · Creative Barber Shop"). */
const titles: [prefix: string, label: string][] = [
  ['/servicios', 'Servicios'],
  ['/galeria', 'Galería'],
  ['/equipo', 'Equipo'],
  ['/reservar', 'Reservar'],
  ['/tienda', 'Tienda'],
  ['/carrito', 'Carrito'],
  ['/pedido/', 'Tu pedido'],
  ['/cuenta', 'Mi cuenta'],
  ['/restablecer', 'Nueva contraseña'],
  ['/resena/', 'Tu opinión'],
  ['/turno/', 'Tu turno'],
  ['/aviso-legal', 'Aviso legal'],
  ['/privacidad', 'Privacidad'],
  ['/terminos-puntos', 'Términos del programa de puntos'],
  ['/contacto', 'Contacto'],
  ['/panel', 'Panel del día'],
  ['/admin', 'Administración'],
]

export function pageTitleFor(pathname: string, name: string, tagline = ''): string {
  if (pathname === '/' || pathname === '') return [name, tagline].filter(Boolean).join(' · ')
  const match = titles.find(([prefix]) => (prefix.endsWith('/') ? pathname.startsWith(prefix) : pathname === prefix || pathname.startsWith(`${prefix}/`)))
  return [match?.[1] ?? 'Página no encontrada', name].filter(Boolean).join(' · ')
}

export function PageTitle() {
  const { pathname } = useLocation()
  const { site } = useSettings()

  useEffect(() => {
    const title = pageTitleFor(pathname, site.name, site.tagline)
    if (title) document.title = title
  }, [pathname, site.name, site.tagline])

  return null
}
