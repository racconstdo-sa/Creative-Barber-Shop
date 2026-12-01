import type { SitePalette } from '../types'

const colorKeys = ['ink', 'coal', 'bone', 'paper', 'brass', 'concrete', 'line'] as const

export function hexToRgbChannels(hex: string): string | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!match) return null

  const value = match[1]
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ].join(' ')
}

/** Aplica la paleta elegida sobrescribiendo las variables CSS del :root. */
export function applyPalette(palette: SitePalette): void {
  const root = document.documentElement

  for (const key of colorKeys) {
    const channels = hexToRgbChannels(palette[key])
    if (channels) root.style.setProperty(`--color-${key}`, channels)
  }

  const themeColor = document.querySelector('meta[name="theme-color"]')
  if (themeColor) themeColor.setAttribute('content', palette.ink)
}
