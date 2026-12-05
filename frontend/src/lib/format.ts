const GT = 'America/Guatemala'

export function formatMoney(cents: number): string {
  const hasDecimals = cents % 100 !== 0
  const value = cents / 100

  return `Q${value.toLocaleString('es-GT', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  })}`
}

export function parseISODate(iso: string): Date {
  // Mediodía local para evitar corrimientos de zona horaria.
  return new Date(`${iso}T12:00:00`)
}

export function todayISO(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: GT })
}

export function addDaysISO(iso: string, days: number): string {
  const date = parseISODate(iso)
  date.setDate(date.getDate() + days)

  return date.toLocaleDateString('en-CA', { timeZone: GT })
}

/**
 * Fecha como día/mes/año (02/12/2026). Acepta "2026-12-02" o una fecha con hora ISO;
 * las de con hora se pasan a la hora de Guatemala.
 */
export function formatDate(iso?: string | null): string {
  if (!iso) return ''
  const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (plain) return `${plain[3]}/${plain[2]}/${plain[1]}`
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: GT, day: '2-digit', month: '2-digit', year: 'numeric' })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  )
  return `${parts.day}/${parts.month}/${parts.year}`
}

/** Día de la semana + fecha: "martes 02/12/2026". */
export function formatLongDate(iso: string): string {
  return `${weekdayLong(iso)} ${formatDate(iso)}`
}

/** Día y mes para tiras de días: "02/12". */
export function formatShortDate(iso: string): string {
  return formatDate(iso).slice(0, 5)
}

export function weekdayShort(iso: string): string {
  return parseISODate(iso).toLocaleDateString('es-GT', { weekday: 'short' })
}

export function weekdayLong(iso: string): string {
  return parseISODate(iso).toLocaleDateString('es-GT', { weekday: 'long' })
}

/** Solo la fecha (día/mes/año) de una fecha con hora. */
export function formatDateTime(iso: string): string {
  return formatDate(iso)
}

/** Fecha y hora: "02/12/2026 14:35". */
export function formatDateTimeFull(iso?: string | null): string {
  if (!iso) return ''
  return `${formatDate(iso)} ${formatClock(iso)}`
}

export function durationLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

export const statusLabel: Record<string, string> = {
  pending: 'Pendiente',
  confirmed: 'Confirmado',
  completed: 'Completado',
  cancelled: 'Cancelado',
  no_show: 'No asistió',
  used: 'Usado',
  expired: 'Vencido',
  ready: 'Listo para recoger',
  delivered: 'Entregado',
}

export const statusTone: Record<string, string> = {
  pending: 'bg-brass/15 text-brass border-brass/40',
  confirmed: 'bg-emerald-500/10 text-emerald-700 border-emerald-700/30',
  completed: 'bg-ink/10 text-ink border-ink/30',
  cancelled: 'bg-red-500/10 text-red-700 border-red-700/30',
  no_show: 'bg-concrete/20 text-concrete border-concrete/40',
  used: 'bg-ink/10 text-ink border-ink/30',
  expired: 'bg-concrete/20 text-concrete border-concrete/40',
  ready: 'bg-emerald-500/10 text-emerald-700 border-emerald-700/30',
  delivered: 'bg-ink/10 text-ink border-ink/30',
}

/** Medios de pago en caja. */
export const paymentLabels: Record<string, string> = {
  cash: 'Efectivo',
  card: 'Tarjeta',
  transfer: 'Transferencia',
  package: 'Paquete',
  gift_card: 'Tarjeta de regalo',
}

/** Solo los medios que entran a la caja (para cobrar pedidos, vender paquetes, etc.). */
export const cashMethodLabels: Record<string, string> = {
  cash: 'Efectivo',
  card: 'Tarjeta',
  transfer: 'Transferencia',
}

/** Hora local (HH:MM) de una fecha ISO. */
export function formatClock(iso: string): string {
  return new Date(iso).toLocaleTimeString('es-GT', { timeZone: GT, hour: '2-digit', minute: '2-digit', hour12: false })
}

/** Nombre visible de una categoría de producto (se cargan libres desde el admin: "merch" → "Merch"). */
export function categoryLabel(category: string): string {
  const text = category.trim()
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : ''
}

/** Desde cuántas unidades se avisa "Quedan N" en la tienda. */
export const LOW_STOCK = 5
