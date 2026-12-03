import { describe, expect, it } from 'vitest'
import { formatPhone, phoneLocalDigits, phoneTel } from './phone'
import { formatDate, formatDateTimeFull, formatLongDate } from './format'
import { dmyToIso, isoToDmy } from '../components/DateInput'

describe('teléfonos +502', () => {
  it('muestra cualquier forma guardada como +502 XXXX XXXX', () => {
    expect(formatPhone('55550004')).toBe('+502 5555 0004')
    expect(formatPhone('5555-0004')).toBe('+502 5555 0004')
    expect(formatPhone('50255550004')).toBe('+502 5555 0004')
    expect(formatPhone('+502 5555 0004')).toBe('+502 5555 0004')
    expect(formatPhone('')).toBe('')
  })

  it('no pierde dígitos con un número a medio escribir ni con uno que empieza con 502', () => {
    expect(phoneLocalDigits('+502 5021')).toBe('5021')
    expect(phoneLocalDigits('50212345')).toBe('50212345')
  })

  it('arma el tel: sin espacios', () => {
    expect(phoneTel('+502 2222 0909')).toBe('+50222220909')
  })
})

describe('fechas día/mes/año', () => {
  it('formatea fechas solas y con hora (hora de Guatemala)', () => {
    expect(formatDate('2026-12-02')).toBe('02/12/2026')
    // 03:00 UTC del 3 = 21:00 del 2 en Guatemala
    expect(formatDate('2026-12-03T03:00:00Z')).toBe('02/12/2026')
    expect(formatDateTimeFull('2026-12-03T03:05:00Z')).toBe('02/12/2026 21:05')
    expect(formatLongDate('2026-12-02')).toBe('miércoles 02/12/2026')
  })

  it('convierte lo que se escribe en el campo de fecha', () => {
    expect(dmyToIso('02/12/2026')).toBe('2026-12-02')
    expect(dmyToIso('31/02/2026')).toBeNull()
    expect(isoToDmy('2026-12-02')).toBe('02/12/2026')
  })
})
