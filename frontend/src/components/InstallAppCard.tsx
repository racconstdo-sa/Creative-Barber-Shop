import { useEffect, useState } from 'react'
import { DevicePhoneMobileIcon } from '@heroicons/react/24/outline'
import { useSettings } from '../context/SettingsContext'
import { canPromptInstall, isIos, isStandalone, onInstallAvailabilityChange, promptInstall } from '../lib/pwa'

/** Invita a instalar el sitio como app para tener el QR a mano. Se oculta si ya está instalada. */
export function InstallAppCard() {
  const { site } = useSettings()
  const [available, setAvailable] = useState(canPromptInstall())
  const [installed, setInstalled] = useState(isStandalone())

  useEffect(() => onInstallAvailabilityChange(() => setAvailable(canPromptInstall())), [])

  if (installed) return null

  const ios = isIos()
  if (!available && !ios) return null

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border border-ink/10 bg-paper/60 p-4">
      <div className="flex items-start gap-3">
        <DevicePhoneMobileIcon className="mt-0.5 h-5 w-5 shrink-0 text-brass" />
        <p className="text-sm leading-relaxed text-ink/70">
          <strong className="text-ink">Instalá {site.name || 'la app'} en tu teléfono.</strong> Abrís tu QR de check-in en un toque,
          incluso sin señal.
          {ios && !available && (
            <span className="mt-1 block text-[12px] text-ink/50">
              En iPhone: tocá Compartir y después “Agregar a inicio”.
            </span>
          )}
        </p>
      </div>
      {available && (
        <button
          type="button"
          className="btn-solid"
          onClick={() => void promptInstall().then((accepted) => accepted && setInstalled(true))}
        >
          Instalar app
        </button>
      )}
    </div>
  )
}
