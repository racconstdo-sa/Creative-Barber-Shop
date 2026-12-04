import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { BellIcon, ChartBarIcon, ScissorsIcon, ShoppingBagIcon } from '@heroicons/react/24/outline'
import { AdminNav, type NavGroup } from './AdminNav'

type K = 'dashboard' | 'notifications' | 'services' | 'shop'

const groups: NavGroup<K>[] = [
  {
    label: 'Operación',
    items: [
      { key: 'dashboard', label: 'Resumen', hint: 'KPIs', icon: ChartBarIcon },
      { key: 'notifications', label: 'Notificaciones', hint: 'Avisos', icon: BellIcon },
    ],
  },
  {
    label: 'Sitio web',
    items: [
      { key: 'services', label: 'Servicios', hint: 'Carta', icon: ScissorsIcon },
      { key: 'shop', label: 'Tienda', hint: 'Stock', icon: ShoppingBagIcon },
    ],
  },
]

// El encabezado de cada categoría se lee "<nombre> <cantidad>" (el botón móvil, "<categoría> <sección>").
const header = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name} \\d+$`, 'i') })

describe('menú de administración', () => {
  it('arranca con la categoría de la sección activa abierta y las demás plegadas', () => {
    render(<AdminNav groups={groups} active="dashboard" onSelect={() => {}} />)

    expect(header('Operación')).toHaveAttribute('aria-expanded', 'true')
    expect(header('Sitio web')).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: /^notificaciones/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^tienda/i })).not.toBeInTheDocument()
  })

  it('abrir una categoría cierra la otra, y elegir una sección avisa', async () => {
    const onSelect = vi.fn()
    render(<AdminNav groups={groups} active="dashboard" onSelect={onSelect} />)

    await userEvent.click(header('Sitio web'))
    expect(header('Operación')).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(screen.getByRole('button', { name: /^tienda/i }))

    expect(onSelect).toHaveBeenCalledWith('shop')
  })

  it('si la sección cambia desde afuera, se despliega su categoría', () => {
    const { rerender } = render(<AdminNav groups={groups} active="dashboard" onSelect={() => {}} />)

    rerender(<AdminNav groups={groups} active="shop" onSelect={() => {}} />)

    expect(header('Sitio web')).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: /^tienda/i })).toHaveAttribute('aria-current', 'page')
  })
})
