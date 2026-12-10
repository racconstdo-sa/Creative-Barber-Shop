import { describe, expect, it } from 'vitest'
import { defaultHomeButtons, defaultSiteSettings, fillTokens, normalizeHome, normalizePages, toSiteConfig } from './site'

describe('configuración del sitio', () => {
  const site = toSiteConfig({ ...defaultSiteSettings, name: 'La Navaja', city: 'Antigua', price_from: 'Q120', points_per_quetzal: 2 })

  it('reemplaza tokens y deja intactos los desconocidos', () => {
    expect(fillTokens('{{name}} en {{city}} desde {{price_from}}', site)).toBe('La Navaja en Antigua desde Q120')
    expect(fillTokens('{{ points_per_quetzal }} pts · {{nada}}', site)).toBe('2 pts · {{nada}}')
    expect(fillTokens('{{photos}} fotos', site, { photos: '8' })).toBe('8 fotos')
    // Formato nuevo, de una llave; lo desconocido queda tal cual.
    expect(fillTokens('{name} en {city} · {nada}', site)).toBe('La Navaja en Antigua · {nada}')
  })

  it('los valores por defecto no traen datos de ninguna barbería', () => {
    expect(defaultSiteSettings.name).toBe('')
    expect(defaultSiteSettings.phone).toBe('')
    expect(defaultSiteSettings.hours).toEqual([])
  })

  it('normaliza la página principal sin romper con datos incompletos', () => {
    const home = normalizeHome({ hero_title: 'Hola', marquee: ['a', 3 as unknown as string], buttons: { cta: 'Dale' } as never })
    expect(home.hero_title).toBe('Hola')
    expect(home.hero_image).toBe('')
    expect(home.marquee).toEqual(['a'])
    expect(home.buttons.cta).toBe('Dale')
    expect(home.buttons.hero_primary).toBe('')
    expect(Object.keys(home.buttons)).toEqual(Object.keys(defaultHomeButtons))
  })

  it('normaliza las páginas internas', () => {
    const pages = normalizePages({ heroes: { team: { title: 'Equipo' } } as never })
    expect(pages.heroes.team.title).toBe('Equipo')
    expect(pages.heroes.services.image).toBe('')
    expect(pages.contact_tips).toEqual([])
  })
})
