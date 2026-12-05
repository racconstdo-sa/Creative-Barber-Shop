import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/render'
import { GalleryTab } from './GalleryTab'
import { api } from '../../lib/api'
import type { AdminGalleryItem } from '../../types'

const photo = (id: number, extra: Partial<AdminGalleryItem> = {}): AdminGalleryItem =>
  ({ id, image_url: `/media/${id}.jpg`, caption: `Foto ${id}`, tag: 'Studio', sort: id, is_active: true, ...extra }) as AdminGalleryItem

beforeEach(() => {
  vi.spyOn(api, 'settings').mockResolvedValue({ data: {} } as never)
  vi.spyOn(api.admin, 'gallery').mockResolvedValue({
    data: [photo(1), photo(2, { is_active: false, tag: 'Detalle' }), photo(3, { tag: 'Detalle' })],
  } as never)
})

describe('Admin › Galería', () => {
  it('filtra por visibilidad y etiqueta', async () => {
    renderApp(<GalleryTab />, '/admin')

    expect(await screen.findByText('Foto 1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Ocultas\s*1/ })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Ocultas/ }))
    expect(screen.queryByText('Foto 1')).not.toBeInTheDocument()
    expect(screen.getByText('Foto 2')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Todas\s*3/ }))
    await userEvent.selectOptions(screen.getByLabelText('Filtrar por etiqueta'), 'Detalle')
    expect(screen.queryByText('Foto 1')).not.toBeInTheDocument()
    expect(screen.getByText('Foto 3')).toBeInTheDocument()
  })

  it('oculta desde la miniatura sin recargar la lista', async () => {
    const update = vi.spyOn(api.admin, 'updateGallery').mockResolvedValue({ message: 'ok', data: photo(1, { is_active: false }) } as never)
    renderApp(<GalleryTab />, '/admin')

    const tile = (await screen.findByText('Foto 1')).closest('li')!
    await userEvent.click(within(tile).getByRole('button', { name: 'Ocultar del sitio' }))

    expect(update).toHaveBeenCalledWith(1, expect.objectContaining({ is_active: false }))
    expect(await within(tile).findByText('Oculta')).toBeInTheDocument()
    expect(api.admin.gallery).toHaveBeenCalledTimes(1)
  })

  it('borrar desde la ventana pide confirmación', async () => {
    const del = vi.spyOn(api.admin, 'deleteGallery').mockResolvedValue({ message: 'Foto eliminada.' } as never)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    renderApp(<GalleryTab />, '/admin')

    await userEvent.click(await screen.findByRole('button', { name: 'Editar Foto 3' }))
    const dialog = screen.getByRole('dialog', { name: 'Foto 3' })

    await userEvent.click(within(dialog).getByRole('button', { name: /Borrar foto/ }))
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(del).not.toHaveBeenCalled()

    await userEvent.click(within(dialog).getByRole('button', { name: /Borrar foto/ }))
    expect(del).toHaveBeenCalledWith(3)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.queryByText('Foto 3')).not.toBeInTheDocument()
  })
})
