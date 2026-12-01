import { Link } from 'react-router-dom'
import { useSettings } from '../context/SettingsContext'

export function Logo({ light = false }: { light?: boolean }) {
  const { site } = useSettings()

  return (
    <Link to="/" className="group flex items-baseline gap-3" aria-label={`${site.name} · inicio`}>
      <span
        className={`font-script text-[34px] leading-none transition-colors sm:text-[38px] ${
          light ? 'text-bone' : 'text-ink'
        }`}
      >
        {site.name}
      </span>
      <span
        className={`hidden font-mono text-[9px] uppercase leading-[1.3] tracking-[0.28em] sm:block ${
          light ? 'text-bone/60' : 'text-ink/55'
        }`}
      >
        Barber
        <br />
        Studio
      </span>
    </Link>
  )
}
