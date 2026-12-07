import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/render'
import { ContentTab } from './ContentTab'
import { api, ApiError } from '../../lib/api'

const legal = {
  aviso: { intro: 'Intro aviso', blocks: [{ heading: 'Responsable', body: ['Creative Barber Shop S.A.'] }] },
  privacidad: { intro: 'Intro privacidad', blocks: [{ heading: 'Qué datos guardamos', body: ['Nombre y teléfono.'] }, { heading: 'Para qué', body: ['Para tus turnos.'] }] },
  terminos: { intro: 'Intro términos', blocks: [] },
}

beforeEach(() => {
  vi.spyOn(api, 'settings').mockResolvedValue({ data: { legal, announcement: { enabled: false, text: '', link_label: '', link_url: '' } } } as never)
})

const tab = (name: string) => screen.getByRole('tab', { name: new RegExp(name) })

describe('Admin › Contenido', () => {
  it('una sección por pestaña, con los bloques legales plegados', async () => {
    renderApp(<ContentTab />, '/admin')

    expect(tab('Aviso del sitio')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Mostrar aviso en el sitio')).toBeInTheDocument()

    await userEvent.click(tab('Privacidad'))
    expect(await screen.findByText('2 bloque(s)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /1\. Qué datos guardamos/ })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByDisplayValue('Qué datos guardamos')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /1\. Qué datos guardamos/ }))
    expect(screen.getByDisplayValue('Qué datos guardamos')).toBeInTheDocument()
  })

  it('marca la pestaña con cambios y un bloque nuevo se abre solo', async () => {
    renderApp(<ContentTab />, '/admin')
    await userEvent.click(tab('Términos'))
    await screen.findByText('0 bloque(s)')

    await userEvent.click(screen.getByRole('button', { name: 'Agregar bloque' }))
    expect(screen.getByDisplayValue('Nuevo bloque')).toBeInTheDocument()
    expect(within(tab('Términos')).getByLabelText('con cambios sin guardar')).toBeInTheDocument()
    expect(screen.getByText('Cambios sin guardar en: Términos de puntos')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(screen.getByText('Sin cambios')).toBeInTheDocument()
  })

  it('si el servidor rechaza un campo de otra pestaña, abre esa pestaña', async () => {
    vi.spyOn(api.admin, 'updateSettings').mockRejectedValue(new ApiError('Datos inválidos', 422, { 'legal.privacidad.blocks.0.heading': ['El encabezado es obligatorio.'] }))
    renderApp(<ContentTab />, '/admin')
    await waitFor(() => expect(api.settings).toHaveBeenCalled())

    fireEvent.submit(screen.getByRole('button', { name: /Guardar/ }).closest('form')!)
    await waitFor(() => expect(tab('Privacidad')).toHaveAttribute('aria-selected', 'true'))
  })
})
