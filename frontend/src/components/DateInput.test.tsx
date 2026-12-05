import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { DateInput } from './DateInput'

function Birthday({ onChange = vi.fn(), initial = '' }: { onChange?: (value: string) => void; initial?: string }) {
  const [value, setValue] = useState(initial)
  return (
    <DateInput
      ariaLabel="Fecha de cumpleaños"
      value={value}
      min="1920-01-01"
      max="2026-12-05"
      calendar="custom"
      calendarStart="years"
      calendarYear={2001}
      onChange={(next) => {
        setValue(next)
        onChange(next)
      }}
    />
  )
}

describe('calendario propio', () => {
  it('se elige año, mes y día sin pasar mes por mes', async () => {
    const onChange = vi.fn()
    render(<Birthday onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: 'Abrir calendario' }))
    const dialog = screen.getByRole('dialog', { name: 'Elegir fecha' })
    expect(dialog).toHaveTextContent('1992 – 2003')

    await userEvent.click(screen.getByRole('button', { name: '1995' }))
    await userEvent.click(screen.getByRole('button', { name: 'Jun' }))
    await userEvent.click(screen.getByRole('button', { name: '15 de junio de 1995' }))

    expect(onChange).toHaveBeenLastCalledWith('1995-06-15')
    expect(screen.getByLabelText('Fecha de cumpleaños')).toHaveValue('15/06/1995')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('con fecha elegida abre en ese mes y no deja pasar de la fecha máxima', async () => {
    render(<Birthday initial="2026-12-01" />)

    await userEvent.click(screen.getByRole('button', { name: 'Abrir calendario' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Diciembre 2026')
    expect(screen.getByRole('button', { name: '1 de diciembre de 2026' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '6 de diciembre de 2026' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled()

    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('sin la opción sigue usando el calendario del navegador', () => {
    render(<DateInput value="" onChange={vi.fn()} ariaLabel="Fecha" />)
    expect(screen.getByRole('button', { name: 'Abrir calendario' })).not.toHaveAttribute('aria-expanded')
    expect(document.querySelector('input[type="date"]')).not.toBeNull()
  })
})
