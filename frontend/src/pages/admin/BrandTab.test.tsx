import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/render'
import { BrandTab } from './BrandTab'
import { api, ApiError } from '../../lib/api'

beforeEach(() => {
  vi.spyOn(api, 'settings').mockResolvedValue({ data: {} } as never)
})

const tab = (name: string) => screen.getByRole('tab', { name: new RegExp(name) })

describe('Admin › Marca y contacto', () => {
  it('muestra una sección por vez y recuerda la última abierta', async () => {
    const { unmount } = renderApp(<BrandTab />, '/admin')

    expect(tab('Identidad')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Nombre de la barbería')).toBeInTheDocument()
    expect(screen.queryByText('Seña en línea')).not.toBeInTheDocument()

    await userEvent.click(tab('Reglas y seña'))
    expect(screen.getByText('Seña en línea')).toBeInTheDocument()
    expect(screen.queryByText('Nombre de la barbería')).not.toBeInTheDocument()

    unmount()
    renderApp(<BrandTab />, '/admin')
    expect(tab('Reglas y seña')).toHaveAttribute('aria-selected', 'true')
  })

  it('marca la pestaña con cambios sin guardar y los conserva al cambiar de sección', async () => {
    renderApp(<BrandTab />, '/admin')
    await waitFor(() => expect(api.settings).toHaveBeenCalled())

    const name = screen.getByLabelText('Nombre de la barbería')
    await userEvent.clear(name)
    await userEvent.type(name, 'Otra Barbería')

    expect(within(tab('Identidad')).getByLabelText('con cambios sin guardar')).toBeInTheDocument()
    expect(screen.getByText('Cambios sin guardar en: Identidad')).toBeInTheDocument()

    await userEvent.click(tab('Colores'))
    await userEvent.click(tab('Identidad'))
    expect(screen.getByLabelText('Nombre de la barbería')).toHaveValue('Otra Barbería')

    await userEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(screen.getByText('Sin cambios')).toBeInTheDocument()
  })

  it('si el servidor rechaza un campo de otra sección, abre esa sección', async () => {
    vi.spyOn(api.admin, 'updateSettings').mockRejectedValue(
      new ApiError('Datos inválidos', 422, { 'home.hero_title': ['El título es demasiado largo.'] }),
    )
    renderApp(<BrandTab />, '/admin')

    // submit directo: en la prueba los campos obligatorios arrancan vacíos y el navegador frenaría el envío.
    fireEvent.submit(screen.getByRole('button', { name: /Guardar/ }).closest('form')!)
    await waitFor(() => expect(api.admin.updateSettings).toHaveBeenCalled())

    await waitFor(() => expect(tab('Página principal')).toHaveAttribute('aria-selected', 'true'))
    expect(screen.getAllByText('El título es demasiado largo.').length).toBeGreaterThan(0)
  })
})
