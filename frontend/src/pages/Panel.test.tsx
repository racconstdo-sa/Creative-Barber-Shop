import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../test/render'
import { Panel } from './Panel'
import { api, ApiError, tokenStore } from '../lib/api'
import type { BarberLookup, User } from '../types'

const diego = { id: 7, name: 'Diego Marroquín', email: 'diego@test', role: 'barber', permissions: ['barber.panel'] } as unknown as User

beforeEach(() => {
  tokenStore.set('token')
  vi.spyOn(api, 'settings').mockResolvedValue({ data: {} } as never)
  vi.spyOn(api, 'me').mockResolvedValue({ user: diego, balance: 0 } as never)
  vi.spyOn(api, 'agenda').mockResolvedValue({
    date: '2026-12-01', barber: null, appointments: [], summary: { total: 0, completed: 0, pending: 0, revenue_cents: 0 },
  } as never)
  Object.defineProperty(navigator, 'vibrate', { configurable: true, value: vi.fn() })
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

function lookup(overrides: Partial<BarberLookup> = {}, appointment: Record<string, unknown> = {}): BarberLookup {
  return {
    action: 'checkin',
    customer_has_account: true,
    points_per_quetzal: 1,
    next_appointment: { start_time: '11:00', customer_name: 'Siguiente' },
    services: [
      { id: 14, name: 'Corte clásico', price_cents: 15000, duration_min: 45 },
      { id: 15, name: 'Fade / degradado', price_cents: 16000, duration_min: 45 },
      { id: 18, name: 'Perfilado de barba', price_cents: 9000, duration_min: 30 },
    ],
    appointment: {
      code: 'CB-T2Y5MA', status: 'confirmed', date: '2026-12-01', start_time: '10:00', end_time: '10:45',
      price_cents: 15000, points_awarded: 0, checked_in_at: null, customer_name: 'Cliente Demo', extras: [],
      service: { id: 14, name: 'Corte clásico' }, barber: { id: 1, name: 'Diego' },
      ...appointment,
    } as never,
    ...overrides,
  }
}

async function openCode(code: string) {
  renderApp(<Panel />, '/panel')
  await userEvent.type(await screen.findByPlaceholderText(/-XXXXXX$/), code)
  await userEvent.click(screen.getByRole('button', { name: /validar qr/i }))
  return screen.findByRole('dialog')
}

async function validate(code: string) {
  vi.spyOn(api, 'barberLookup').mockResolvedValue(lookup())
  await openCode(code)
  await userEvent.click(screen.getByRole('button', { name: 'Efectivo' }))
  await userEvent.click(screen.getByRole('button', { name: 'Validar' }))
}

const cash = { payment_method: 'cash', payment_reference: undefined, gift_code: undefined, tip_cents: 0 }

describe('panel · resultado de validar un QR', () => {
  it('si sale bien muestra el aviso en el centro con los puntos y vibra', async () => {
    vi.spyOn(api, 'checkin').mockResolvedValue({ message: 'Validado. +150 puntos para Cliente Demo.', balance: 0 } as never)

    await validate('CB-T2Y5MA')

    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('Turno validado')
    expect(dialog).toHaveTextContent('CB-T2Y5MA')
    expect(dialog).toHaveTextContent('+150 puntos para Cliente Demo')
    expect(navigator.vibrate).toHaveBeenCalledWith(120)

    await userEvent.click(screen.getByRole('button', { name: 'Listo' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('si falla muestra el motivo', async () => {
    vi.spyOn(api, 'checkin').mockRejectedValue(new ApiError('x', 422, { code: ['Ese turno ya fue validado.'] }))

    await validate('CB-T2Y5MA')

    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('No se pudo validar')
    expect(dialog).toHaveTextContent('Ese turno ya fue validado.')
    expect(navigator.vibrate).toHaveBeenCalledWith([80, 60, 80])
  })
})

describe('panel · cambiar o agregar servicio en la silla', () => {
  it('muestra el turno antes de validar y, sin cambios, valida tal cual', async () => {
    vi.spyOn(api, 'barberLookup').mockResolvedValue(lookup())
    const checkin = vi.spyOn(api, 'checkin').mockResolvedValue({ message: 'Validado. +150 puntos para Cliente Demo.', balance: 0 } as never)

    const dialog = await openCode('cb-t2y5ma')
    expect(dialog).toHaveTextContent('Cliente Demo')
    expect(dialog).toHaveTextContent('Corte clásico')
    expect(dialog).toHaveTextContent('+150')

    // Sin elegir el cobro no se puede validar.
    expect(screen.getByRole('button', { name: 'Validar' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Efectivo' }))
    await userEvent.click(screen.getByRole('button', { name: 'Validar' }))
    expect(checkin).toHaveBeenCalledWith('CB-T2Y5MA', cash, { service_id: undefined, extra_service_ids: undefined })
  })

  it('cambia el servicio y agrega otro: muestra total, puntos y el cruce con la cita siguiente', async () => {
    vi.spyOn(api, 'barberLookup').mockResolvedValue(lookup())
    const checkin = vi.spyOn(api, 'checkin').mockResolvedValue({ message: 'Validado. +250 puntos.', balance: 0 } as never)

    const dialog = await openCode('CB-T2Y5MA')
    await userEvent.click(screen.getByRole('button', { name: /cambiar \/ agregar servicio/i }))
    await userEvent.selectOptions(screen.getByLabelText('Servicio principal'), '15')
    await userEvent.selectOptions(screen.getByLabelText('Servicio para agregar'), '18')
    await userEvent.click(screen.getByRole('button', { name: /agregar$/i }))

    expect(dialog).toHaveTextContent('+250')
    expect(dialog).toHaveTextContent('Q250')
    expect(dialog).toHaveTextContent('se cruza con tu cita de las 11:00 (Siguiente)')

    await userEvent.click(screen.getByRole('button', { name: 'Efectivo' }))
    await userEvent.click(screen.getByRole('button', { name: 'Validar' }))
    expect(checkin).toHaveBeenCalledWith('CB-T2Y5MA', cash, { service_id: 15, extra_service_ids: [18] })
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('Turno validado')
  })

  it('si ya estaba validado hoy, agrega servicios y muestra solo los puntos de diferencia', async () => {
    vi.spyOn(api, 'barberLookup').mockResolvedValue(lookup({ action: 'add_extras' }, { status: 'completed', points_awarded: 150 }))
    const addExtras = vi.spyOn(api, 'barberAddExtras').mockResolvedValue({ message: 'Servicio agregado. +90 puntos para Cliente Demo.', points_added: 90, balance: 0 } as never)

    const dialog = await openCode('CB-T2Y5MA')
    expect(dialog).toHaveTextContent('Turno ya validado')
    expect(screen.getByRole('button', { name: /agregar y sumar puntos/i })).toBeDisabled()

    await userEvent.selectOptions(screen.getByLabelText('Servicio para agregar'), '18')
    await userEvent.click(screen.getByRole('button', { name: /^agregar$/i }))
    expect(dialog).toHaveTextContent('+90')

    await userEvent.click(screen.getByRole('button', { name: /agregar y sumar puntos/i }))
    expect(addExtras).toHaveBeenCalledWith('CB-T2Y5MA', [18])
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('Servicio agregado')
  })
})

describe('panel · canjes del día', () => {
  it('lista los premios entregados ese día', async () => {
    vi.mocked(api.agenda).mockResolvedValue({
      date: '2026-12-01', barber: null, appointments: [], summary: { total: 0, completed: 0, pending: 0, revenue_cents: 0 },
      redemptions: [{
        id: 1, code: 'CB-R-ABC12', status: 'used', points_spent: 600, created_at: null, expires_at: null, used_at: '2026-12-01T22:10:00Z',
        reward_name: 'Perfilado de barba', customer_name: 'Cliente Demo', customer_phone: null, barber_name: 'Diego', used_by_name: 'Diego',
      }],
    } as never)
    renderApp(<Panel />, '/panel')

    expect(await screen.findByText('Perfilado de barba')).toBeInTheDocument()
    expect(screen.getByText('1 aplicados')).toBeInTheDocument()
    expect(screen.getByText('CB-R-ABC12')).toBeInTheDocument()
  })
})

describe('panel · QR de cliente (sin cita)', () => {
  const client = {
    client: { name: 'Cliente Demo', phone: '5555 0004', member_code: 'CB-C-ABCD2345', points: 990 },
    today_appointment: null,
    points_per_quetzal: 1,
    services: [
      { id: 14, name: 'Corte clásico', price_cents: 15000, duration_min: 45 },
      { id: 18, name: 'Perfilado de barba', price_cents: 9000, duration_min: 30 },
    ],
    barbers: [],
  }

  it('pregunta qué servicio se hizo, muestra los puntos y lo registra', async () => {
    const lookupClient = vi.spyOn(api, 'barberClient').mockResolvedValue(client)
    const lookupAppointment = vi.spyOn(api, 'barberLookup')
    const walkIn = vi.spyOn(api, 'walkIn').mockResolvedValue({ message: 'Servicio registrado. +240 puntos para Cliente Demo.', points_awarded: 240, balance: 0 } as never)

    const dialog = await openCode('cb-c-abcd2345')
    expect(lookupClient).toHaveBeenCalledWith('CB-C-ABCD2345')
    expect(lookupAppointment).not.toHaveBeenCalled()
    expect(dialog).toHaveTextContent('Cliente Demo')
    expect(dialog).toHaveTextContent('990 pts')

    const register = screen.getByRole('button', { name: /registrar y sumar puntos/i })
    expect(register).toBeDisabled()

    await userEvent.selectOptions(screen.getByLabelText(/qué servicio se realizó/i), '14')
    await userEvent.selectOptions(screen.getByLabelText('Servicio para agregar'), '18')
    await userEvent.click(screen.getByRole('button', { name: /^agregar$/i }))
    expect(dialog).toHaveTextContent('+240')
    expect(register).toBeDisabled()

    // Con transferencia pide el número.
    await userEvent.click(screen.getByRole('button', { name: 'Transferencia' }))
    expect(register).toBeDisabled()
    await userEvent.type(screen.getByLabelText(/n\.º de transferencia/i), 'trf-777')

    await userEvent.click(register)
    expect(walkIn).toHaveBeenCalledWith(expect.objectContaining({
      member_code: 'CB-C-ABCD2345', service_id: 14, extra_service_ids: [18], payment_method: 'transfer', payment_reference: 'TRF-777',
    }))
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('Servicio registrado')
  })

  it('si el cliente tiene cita hoy ofrece validar esa', async () => {
    vi.spyOn(api, 'barberClient').mockResolvedValue({
      ...client,
      today_appointment: { code: 'CB-T2Y5MA', start_time: '15:00', service: 'Corte clásico', barber: 'Diego' },
    })
    const lookupAppointment = vi.spyOn(api, 'barberLookup').mockResolvedValue(lookup())

    await openCode('CB-C-ABCD2345')
    expect(screen.getByRole('dialog')).toHaveTextContent('Tiene cita hoy a las 15:00')
    await userEvent.click(screen.getByRole('button', { name: /validar la cita CB-T2Y5MA/i }))

    expect(lookupAppointment).toHaveBeenCalledWith('CB-T2Y5MA')
    expect(await screen.findByText('Confirmá el servicio · CB-T2Y5MA')).toBeInTheDocument()
  })
})

describe('panel · cobro al validar', () => {
  it('con tarjeta pide el N.º de autorización y lo muestra en el aviso', async () => {
    vi.spyOn(api, 'barberLookup').mockResolvedValue(lookup())
    const checkin = vi.spyOn(api, 'checkin').mockResolvedValue({ message: 'Validado. +150 puntos para Cliente Demo.', balance: 0 } as never)

    await openCode('CB-T2Y5MA')
    expect(screen.queryByRole('button', { name: 'Después' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Tarjeta' }))
    const validar = screen.getByRole('button', { name: 'Validar' })
    expect(validar).toBeDisabled()

    await userEvent.type(screen.getByLabelText(/n\.º de autorización/i), '004512')
    await userEvent.click(validar)

    expect(checkin).toHaveBeenCalledWith('CB-T2Y5MA', expect.objectContaining({ payment_method: 'card', payment_reference: '004512' }), expect.anything())
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('Cobro: Tarjeta N.º 004512.')
  })
})
