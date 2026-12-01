import { describe, expect, it } from 'vitest'
import { googleCalendarUrl, icsUrl } from './calendar'
import { defaultSiteSettings, toSiteConfig } from '../data/site'
import type { Appointment } from '../types'

describe('agregar al calendario', () => {
  const site = toSiteConfig({ ...defaultSiteSettings, name: 'La Navaja', address: '4a Avenida 1-23', city: 'Antigua' })
  const appointment = {
    code: 'CB-ABC123', status: 'confirmed', date: '2026-12-01', start_time: '10:00', end_time: '10:45',
    price_cents: 15000, points_awarded: 0, checked_in_at: null, customer_name: 'Ana',
    service: { name: 'Corte clásico' }, barber: { name: 'Diego' },
  } as unknown as Appointment

  it('arma el enlace de Google con hora de Guatemala pasada a UTC', () => {
    const url = new URL(googleCalendarUrl(appointment, site, 'https://x.test/turno/t'))
    expect(url.searchParams.get('dates')).toBe('20261201T160000Z/20261201T164500Z')
    expect(url.searchParams.get('text')).toBe('Corte clásico · La Navaja')
    expect(url.searchParams.get('location')).toBe('4a Avenida 1-23, Antigua')
    expect(url.searchParams.get('details')).toContain('CB-ABC123')
  })

  it('el .ics apunta a la API con el enlace privado', () => {
    expect(icsUrl('tok123')).toMatch(/\/appointments\/manage\/tok123\/calendar\.ics$/)
  })
})
