import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/render'
import { RedemptionsPanel } from './RedemptionsPanel'
import { api } from '../../lib/api'

const page = {
  data: [
    {
      id: 1, code: 'CB-R-ABC12', status: 'used', points_spent: 600, created_at: '2026-12-01T20:00:00Z', expires_at: '2026-12-31',
      used_at: '2026-12-01T22:10:00Z', reward_name: 'Perfilado de barba', customer_name: 'Cliente Demo', customer_phone: '5555 0004',
      barber_name: 'Diego Marroquín', used_by_name: 'Diego Marroquín',
    },
  ],
  meta: { current_page: 1, last_page: 1, total: 1 },
  summary: { redemptions: 1, points: 600, used: 1, pending: 0 },
}

beforeEach(() => {
  vi.spyOn(api, 'settings').mockResolvedValue({ data: {} } as never)
  vi.spyOn(api.admin, 'barbers').mockResolvedValue({ data: [{ id: 7, name: 'Diego Marroquín' }] } as never)
})

afterEach(() => vi.restoreAllMocks())

describe('Admin › Premios › Canjes', () => {
  it('muestra quién entregó cada canje y filtra por barbero y estado', async () => {
    const list = vi.spyOn(api.admin, 'redemptions').mockResolvedValue(page as never)
    renderApp(<RedemptionsPanel />, '/admin')

    expect(await screen.findByText('Perfilado de barba')).toBeInTheDocument()
    expect(screen.getByText(/entregado .* · Diego Marroquín/)).toBeInTheDocument()
    expect(screen.getByText('Entregado')).toBeInTheDocument()

    await screen.findByRole('option', { name: 'Diego Marroquín' })
    await userEvent.selectOptions(screen.getByLabelText('Barbero'), '7')
    await userEvent.selectOptions(screen.getByLabelText('Estado'), 'used')

    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ barber_id: 7, status: 'used', page: 1 })))
  })
})
