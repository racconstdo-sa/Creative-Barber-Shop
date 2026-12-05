import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../test/render'
import { Account } from './Account'
import { api, tokenStore } from '../lib/api'
import type { AccountData, User } from '../types'

const ana = {
  id: 4, name: 'Ana Pérez', email: 'ana@test', role: 'client', email_verified: true, comeback_reminders: true,
} as unknown as User

const account = {
  user: ana,
  balance: 900,
  member_code: 'CB-C-PRUEBA01',
  upcoming: [],
  history: [],
  transactions: [],
  redemptions: [],
  rewards: [{ id: 1, name: 'Corte + barba', points_cost: 1200 }],
  orders: [],
} as unknown as AccountData

beforeEach(() => {
  tokenStore.set('token')
  vi.spyOn(api, 'settings').mockResolvedValue({ data: {} } as never)
  vi.spyOn(api, 'me').mockResolvedValue({ user: ana, balance: 900 } as never)
  vi.spyOn(api, 'account').mockResolvedValue(account)
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('mi cuenta', () => {
  it('arriba muestra el saldo junto al saludo y abre en Mi QR', async () => {
    renderApp(<Account />, '/cuenta')

    expect(await screen.findByRole('heading', { name: 'Hola, Ana.' })).toBeInTheDocument()
    expect(await screen.findByText('Te faltan 300 pts para Corte + barba.')).toBeInTheDocument()

    const tabs = screen.getAllByRole('tab')
    expect(tabs[0]).toHaveTextContent('Mi QR')
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByText('CB-C-PRUEBA01')).toBeInTheDocument()

    // Las preferencias ya no ocupan lugar arriba: están en su pestaña.
    expect(screen.queryByText(/avisame cuando me toque el próximo corte/i)).not.toBeInTheDocument()
  })

  it('las preferencias están en su pestaña', async () => {
    renderApp(<Account />, '/cuenta')
    await screen.findByText('CB-C-PRUEBA01')

    await userEvent.click(screen.getByRole('tab', { name: 'Preferencias' }))

    expect(screen.getByRole('checkbox', { name: /avisame cuando me toque el próximo corte/i })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /mandame promociones/i })).toBeInTheDocument()
  })

  it('el botón de puntos de arriba abre la pestaña Puntos', async () => {
    renderApp(<Account />, '/cuenta?tab=turnos')
    await screen.findByText('Te faltan 300 pts para Corte + barba.')

    await userEvent.click(screen.getByRole('button', { name: /tus puntos/i }))

    const active = screen.getAllByRole('tab').find((tab) => tab.getAttribute('aria-selected') === 'true')
    expect(active).toBeDefined()
    expect(within(active!).getByText('Puntos')).toBeInTheDocument()
  })
})
