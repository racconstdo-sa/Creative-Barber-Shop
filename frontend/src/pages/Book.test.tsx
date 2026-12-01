import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../test/render'
import { Book } from './Book'
import { api } from '../lib/api'
import type { Barber, Service } from '../types'

const service: Service = {
  id: 1, slug: 'corte', name: 'Corte', description: '', duration_min: 45, price_cents: 15000,
  category_id: null, category: null, is_featured: true,
}
const barber: Barber = { id: 3, slug: 'diego', name: 'Diego', title: 'Barbero', bio: '', photo_url: '', instagram: '' }

beforeEach(() => {
  vi.spyOn(api, 'settings').mockResolvedValue({ data: {} } as never)
})

describe('reserva', () => {
  it('sin servicios cargados avisa en vez de mostrar una lista vacía', async () => {
    vi.spyOn(api, 'services').mockResolvedValue({ data: [], featured: [], categories: [] })
    vi.spyOn(api, 'barbers').mockResolvedValue({ data: [] } as never)

    renderApp(<Book />, '/reservar')

    expect(await screen.findByText(/todavía no hay servicios para reservar en línea/i)).toBeInTheDocument()
  })

  it('en un día lleno se puede anotar en la lista de espera', async () => {
    vi.spyOn(api, 'services').mockResolvedValue({ data: [service], featured: [], categories: [] })
    vi.spyOn(api, 'barbers').mockResolvedValue({ data: [barber] } as never)
    vi.spyOn(api, 'calendar').mockResolvedValue({ data: [{ date: '2026-12-01', weekday: 2, available: false, works: true }] })
    vi.spyOn(api, 'availability').mockResolvedValue({ date: '2026-12-01', slots: [], is_open: true })
    const join = vi.spyOn(api, 'joinWaitlist').mockResolvedValue({ message: 'Listo, quedaste en la lista de espera.' })

    // El enlace del aviso trae servicio, barbero y fecha.
    renderApp(<Book />, '/reservar?service=corte&barber=diego&date=2026-12-01')

    await userEvent.click(await screen.findByRole('button', { name: /anotarme en la lista de espera/i }))
    await userEvent.type(screen.getByLabelText(/^nombre$/i), 'Marta')
    await userEvent.type(screen.getByLabelText(/^whatsapp$/i), '4444 1111')
    await userEvent.click(screen.getByRole('checkbox'))
    await userEvent.click(screen.getByRole('button', { name: /avisarme si se libera/i }))

    await waitFor(() => expect(join).toHaveBeenCalled())
    expect(join.mock.calls[0][0]).toMatchObject({
      service_id: 1, barber_id: null, date: '2026-12-01', customer_name: 'Marta', customer_phone: '4444 1111',
    })
    expect(await screen.findByText(/quedaste en la lista de espera/i)).toBeInTheDocument()
  })
})
