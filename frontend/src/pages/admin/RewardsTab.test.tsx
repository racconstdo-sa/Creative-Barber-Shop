import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/render'
import { api } from '../../lib/api'
import { RewardsTab } from './RewardsTab'

const reward = (id: number, name: string, is_active: boolean) =>
  ({ id, name, slug: name, description: '', points_cost: 500, stock: null, is_active, sort: id })

beforeEach(() => {
  vi.restoreAllMocks()
  vi.spyOn(api, 'settings').mockResolvedValue({ data: {} } as never)
  vi.spyOn(api.admin, 'rewards').mockResolvedValue({ data: [reward(1, 'Corte gratis', true), reward(2, 'Pomada de regalo', false), reward(3, 'Cera de regalo', false)] } as never)
  // El panel de canjes de la misma pestaña no importa acá.
  vi.spyOn(api.admin, 'redemptions').mockReturnValue(new Promise(() => {}) as never)
  vi.spyOn(api.admin, 'barbers').mockResolvedValue({ data: [] } as never)
})

describe('Admin › Premios', () => {
  it('filtra entre activos y archivados', async () => {
    renderApp(<RewardsTab />, '/admin')
    const filters = await screen.findByRole('group', { name: 'Filtrar premios' })

    expect(within(filters).getByRole('button', { name: /Activos\s*1/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Corte gratis')).toBeInTheDocument()
    expect(screen.queryByText('Pomada de regalo')).not.toBeInTheDocument()

    await userEvent.click(within(filters).getByRole('button', { name: /Archivados\s*2/ }))
    expect(screen.getByText('Pomada de regalo')).toBeInTheDocument()
    expect(screen.getByText('Cera de regalo')).toBeInTheDocument()
    expect(screen.queryByText('Corte gratis')).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Publicar' })).toHaveLength(2)
  })
})
