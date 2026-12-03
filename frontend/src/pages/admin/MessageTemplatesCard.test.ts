import { describe, expect, it } from 'vitest'
import { renderTemplate } from './MessageTemplatesCard'

describe('renderTemplate', () => {
  it('rellena los datos y saca los tramos opcionales sin datos', () => {
    const tpl = 'Recordatorio: cita {codigo} a las {hora}[ con {barbero}].'
    expect(renderTemplate(tpl, { codigo: 'CB-1', hora: '16:00', barbero: 'Diego' })).toBe('Recordatorio: cita CB-1 a las 16:00 con Diego.')
    expect(renderTemplate(tpl, { codigo: 'CB-1', hora: '16:00', barbero: '' })).toBe('Recordatorio: cita CB-1 a las 16:00.')
  })

  it('deja tal cual un dato desconocido y respeta los saltos de línea', () => {
    expect(renderTemplate('Hola {nombre}\n\n\n\nChau {otro}', { nombre: 'Hugo' })).toBe('Hola Hugo\n\nChau {otro}')
  })
})
