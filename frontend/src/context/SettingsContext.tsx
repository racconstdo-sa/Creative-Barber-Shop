import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { defaultAnnouncement, defaultLegalContent, defaultSiteSettings, normalizeAnnouncement, normalizeHome, normalizeLegal, normalizePages, normalizePalette, toSiteConfig } from '../data/site'
import type { SiteConfig } from '../data/site'
import { api } from '../lib/api'
import { applyPalette } from '../lib/theme'
import type { SiteSettings } from '../types'

type SettingsContextValue = {
  settings: SiteSettings
  site: SiteConfig
  loading: boolean
  refresh: () => Promise<void>
  apply: (settings: SiteSettings) => void
}

const SettingsContext = createContext<SettingsContextValue | null>(null)

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<SiteSettings>(defaultSiteSettings)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const data = await api.settings()
      if (data.data && Object.keys(data.data).length > 0) {
        setSettings({
          ...defaultSiteSettings,
          ...data.data,
          policies: data.policies ?? defaultSiteSettings.policies,
          palette: normalizePalette(data.data.palette),
          legal: normalizeLegal(data.data.legal ?? defaultLegalContent),
          announcement: normalizeAnnouncement(data.data.announcement ?? defaultAnnouncement),
          home: normalizeHome(data.data.home),
          pages: normalizePages(data.data.pages),
        })
      }
    } catch {
      // Si el API no responde seguimos con los valores por defecto.
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const apply = useCallback((next: SiteSettings) => {
    setSettings({
      ...defaultSiteSettings,
      ...next,
      palette: normalizePalette(next.palette),
      legal: normalizeLegal(next.legal ?? defaultLegalContent),
      announcement: normalizeAnnouncement(next.announcement ?? defaultAnnouncement),
      home: normalizeHome(next.home),
      pages: normalizePages(next.pages),
    })
  }, [])

  const site = useMemo(() => toSiteConfig(settings), [settings])

  useEffect(() => {
    applyPalette(site.palette)
  }, [site.palette])

  useEffect(() => {
    // El título de la pestaña lo pone PageTitle según la página; acá queda el de compartir.
    const title = [site.name, site.tagline].filter(Boolean).join(' · ')

    const description = document.querySelector('meta[name="description"]')
    if (description && site.description) description.setAttribute('content', site.description)

    const ogTitle = document.querySelector('meta[property="og:title"]')
    if (ogTitle && title) ogTitle.setAttribute('content', title)

    const appTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]')
    if (appTitle && (site.shortName || site.name)) appTitle.setAttribute('content', site.shortName || site.name)

    const ogDescription = document.querySelector('meta[property="og:description"]')
    if (ogDescription && site.description) ogDescription.setAttribute('content', site.description)
  }, [site])

  const value = useMemo(
    () => ({ settings, site, loading, refresh, apply }),
    [settings, site, loading, refresh, apply],
  )

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

export function useSettings() {
  const context = useContext(SettingsContext)

  if (!context) throw new Error('useSettings debe usarse dentro de SettingsProvider')

  return context
}
