/** Teléfonos de Guatemala: siempre +502 y 8 dígitos. */
export const PHONE_PREFIX = '+502'

/** Los dígitos locales (hasta 8), sin el 502. */
export function phoneLocalDigits(value?: string | null): string {
  const text = String(value ?? '').trim()
  // "+502 ..." se quita como texto, así un número a medio escribir ("+502 5021") no pierde dígitos.
  let digits = (text.startsWith(PHONE_PREFIX) ? text.slice(PHONE_PREFIX.length) : text).replace(/\D+/g, '')
  if (!text.startsWith(PHONE_PREFIX) && digits.length === 11 && digits.startsWith('502')) digits = digits.slice(3)
  return digits.slice(0, 8)
}

/** "5555 0004" (lo que se escribe después del +502). */
export function phoneLocalDisplay(value?: string | null): string {
  const d = phoneLocalDigits(value)
  return d.length > 4 ? `${d.slice(0, 4)} ${d.slice(4)}` : d
}

/** "+502 5555 0004" para mostrar; vacío si no hay número. Si no es de 8 dígitos se deja como vino. */
export function formatPhone(value?: string | null): string {
  if (!value || !String(value).trim()) return ''
  let digits = String(value).replace(/\D+/g, '')
  if (digits.length === 11 && digits.startsWith('502')) digits = digits.slice(3)
  if (digits.length !== 8) return String(value)
  return `${PHONE_PREFIX} ${digits.slice(0, 4)} ${digits.slice(4)}`
}

/** "+50255550004", para enlaces tel:. */
export function phoneTel(value?: string | null): string {
  const d = phoneLocalDigits(value)
  return d.length === 8 ? `${PHONE_PREFIX}${d}` : String(value ?? '')
}
