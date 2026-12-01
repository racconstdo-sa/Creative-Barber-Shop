import { apiUrl } from './api'
import type { Appointment } from '../types'
import type { SiteConfig } from '../data/site'

/** Enlaces para agregar un turno al calendario. */

// Hora de Guatemala (UTC-6, sin horario de verano) → UTC en formato de Google.
function toUtcStamp(date: string, time: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  const utc = new Date(Date.UTC(y, m - 1, d, hh + 6, mm))
  return utc.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

export function googleCalendarUrl(appointment: Appointment, site: SiteConfig, manageUrl?: string): string {
  const title = `${appointment.service?.name ?? 'Turno'} · ${site.name}`.trim()
  const details = [`Código ${appointment.code}`, appointment.barber ? `con ${appointment.barber.name}` : '', manageUrl ? `Ver o cancelar: ${manageUrl}` : '']
    .filter(Boolean)
    .join('\n')
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${toUtcStamp(appointment.date, appointment.start_time)}/${toUtcStamp(appointment.date, appointment.end_time)}`,
    details,
    location: [site.address, site.city].filter(Boolean).join(', '),
  })
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

export const icsUrl = (manageToken: string) => apiUrl(`/appointments/manage/${manageToken}/calendar.ics`)
export const manageUrl = (manageToken: string) => `${window.location.origin}/turno/${manageToken}`
