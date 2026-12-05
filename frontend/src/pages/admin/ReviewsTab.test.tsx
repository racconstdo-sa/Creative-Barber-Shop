import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/render'
import { ReviewsTab } from './ReviewsTab'
import { api } from '../../lib/api'
import type { AdminReview } from '../../types'

const review = (id: number, extra: Partial<AdminReview> = {}): AdminReview =>
  ({
    id, rating: 5, comment: 'Muy buen corte.', customer_name: `Cliente ${id}`, is_published: false, appointment_code: `CB-${id}`,
    submitted_at: '2026-12-01T15:00:00Z', service: 'Corte clásico', barber: { name: 'Diego' }, ...extra,
  }) as AdminReview

const page = (data: AdminReview[], current = 1, last = 1, total = data.length) => ({
  data, meta: { current_page: current, last_page: last, per_page: 20, total },
  summary: { all: 30, published: 5, unpublished: 25 },
  by_barber: [{ barber_id: 3, barber_name: 'Diego', avg_rating: 4.6, total: 20 }, { barber_id: 4, barber_name: 'Sofía', avg_rating: 4.9, total: 10 }],
  pending_requests: 2,
})

beforeEach(() => {
  vi.spyOn(api, 'settings').mockResolvedValue({ data: {} } as never)
})

describe('Admin › Reseñas', () => {
  it('arranca en "Sin publicar" con cantidades y carga más dentro de la lista', async () => {
    const list = vi.spyOn(api.admin, 'reviews').mockImplementation((async (params: { page?: number } = {}) =>
      (params.page ?? 1) === 1
        ? page(Array.from({ length: 20 }, (_, i) => review(i + 1)), 1, 2, 25)
        : page(Array.from({ length: 5 }, (_, i) => review(i + 21)), 2, 2, 25)) as never)

    renderApp(<ReviewsTab />, '/admin')

    expect(await screen.findByText('Cliente 1')).toBeInTheDocument()
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ status: 'unpublished', page: 1 }))
    expect(screen.getByRole('tab', { name: /Sin publicar\s*25/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: /Publicadas\s*5/ })).toBeInTheDocument()
    expect(await screen.findByText('Cliente 25')).toBeInTheDocument()
    expect(screen.getByText('25 de 25')).toBeInTheDocument()
  })

  it('publicar saca la reseña de "Sin publicar" y ajusta las cantidades', async () => {
    vi.spyOn(api.admin, 'reviews').mockResolvedValue(page([review(1), review(2)]) as never)
    const update = vi.spyOn(api.admin, 'updateReview').mockResolvedValue({ message: 'Reseña publicada en el sitio.', review: review(1, { is_published: true }) } as never)
    renderApp(<ReviewsTab />, '/admin')

    const row = (await screen.findByText('Cliente 1')).closest('li')!
    await userEvent.click(within(row).getByRole('button', { name: 'Publicar en el sitio' }))

    expect(update).toHaveBeenCalledWith(1, true)
    await waitFor(() => expect(screen.queryByText('Cliente 1')).not.toBeInTheDocument())
    expect(screen.getByRole('tab', { name: /Sin publicar\s*24/ })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Publicadas\s*6/ })).toBeInTheDocument()
  })

  it('tocar un barbero en "Por barbero" muestra todas sus reseñas', async () => {
    const list = vi.spyOn(api.admin, 'reviews').mockResolvedValue(page([review(1)]) as never)
    renderApp(<ReviewsTab />, '/admin')
    await screen.findByText('Cliente 1')

    await userEvent.click(screen.getByRole('tab', { name: 'Por barbero' }))
    expect(screen.getByText(/2 pedido\(s\) de reseña esperando respuesta/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Sofía/ }))

    expect(screen.getByRole('tab', { name: /Todas/ })).toHaveAttribute('aria-selected', 'true')
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'all', barber_id: 4, page: 1 })))
    expect(screen.getByLabelText('Filtrar por barbero')).toHaveValue('4')
  })
})
