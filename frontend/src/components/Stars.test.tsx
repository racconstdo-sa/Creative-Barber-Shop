import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Stars } from './Stars'

describe('<Stars>', () => {
  it('muestra el puntaje y permite elegir', async () => {
    const onChange = vi.fn()
    render(<Stars value={2} onChange={onChange} />)

    expect(screen.getByLabelText('2 de 5')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '4 estrellas' }))
    expect(onChange).toHaveBeenCalledWith(4)
  })

  it('en solo lectura no tiene botones', () => {
    render(<Stars value={4.6} />)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(screen.getByLabelText('4.6 de 5')).toBeInTheDocument()
  })
})
