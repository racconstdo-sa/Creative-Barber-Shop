import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../test/render'
import { Account } from './Account'
import { api, tokenStore } from '../lib/api'
import type { AccountData, User } from '../types'

const cliente = {
  id: 3, name: 'Cliente Demo', email: 'cliente@test', role: 'client', permissions: [],
  email_verified: true, comeback_reminders: true, marketing_opt_out: false, birthday: null,
} as unknown as User

const account = {
  user: cliente,
  balance: 1200,
  member_code: 'CB-C-PRUEBA01',
  upcoming: [],
  history: [],
  transactions: [],
  redemptions: [],
  rewards: [{ id: 1, name: 'Corte gratis', description: '', points_cost: 1500, stock: null }],
  orders: [],
} as unknown as AccountData

beforeEach(() => {
  tokenStore.set('token')
  vi.spyOn(api, 'settings').mockResolvedValue({ data: {} } as never)
  vi.spyOn(api, 'me').mockResolvedValue({ user: cliente, balance: 1200 } as never)
  vi.spyOn(api, 'account').mockResolvedValue(account)
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

function tabLabels() {
  const nav = document.getElementById('cuenta-pestanas') as HTMLElement
  return within(nav).getAllByRole('button').map((button) => button.textContent)
}

describe('mi cuenta · cliente', () => {
  it('abre en Mi QR, que es la primera pestaña', async () => {
    renderApp(<Account />, '/cuenta')

    expect(await screen.findByText('CB-C-PRUEBA01')).toBeInTheDocument()
    expect(tabLabels()).toEqual(['Mi QR', 'Turnos', 'Puntos', 'Canjes', 'Pedidos', 'Preferencias'])
  })

  it('muestra el saldo compacto en el encabezado, junto al saludo', async () => {
    renderApp(<Account />, '/cuenta?tab=turnos')

    const hint = await screen.findByText(/te faltan 300 pts para corte gratis/i)
    const header = screen.getByRole('heading', { name: /hola, cliente/i }).closest('header') as HTMLElement
    expect(header).toContainElement(hint)
    expect(header).toHaveTextContent('1200pts')

    await userEvent.click(within(header).getByRole('button', { name: /mostrar qr/i }))
    expect(await screen.findByText('CB-C-PRUEBA01')).toBeInTheDocument()
  })

  it('las preferencias de avisos y el cumpleaños viven en su propia pestaña', async () => {
    renderApp(<Account />, '/cuenta')
    await screen.findByText('CB-C-PRUEBA01')

    expect(screen.queryByText(/avisame cuando me toque/i)).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Preferencias' }))
    expect(screen.getByText(/avisame cuando me toque el próximo corte/i)).toBeInTheDocument()
    expect(screen.getByText(/mandame promociones y novedades/i)).toBeInTheDocument()
    expect(screen.getByText(/tu cumpleaños/i)).toBeInTheDocument()
  })
})
