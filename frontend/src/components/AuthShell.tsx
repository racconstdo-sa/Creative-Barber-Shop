import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useSettings } from '../context/SettingsContext'

type Props = {
  eyebrow: string
  title: string
  script?: string
  description: string
  /** Para qué sirve entrar (hasta tres). */
  points?: string[]
  /** Debajo del formulario (enlaces secundarios). */
  footer?: ReactNode
  children: ReactNode
}

/**
 * Pantalla de acceso (Mi cuenta, Panel, Admin): a la izquierda la marca, sobre la foto del
 * studio que se carga en Admin › Marca; a la derecha el formulario.
 */
export function AuthShell({ eyebrow, title, script, description, points = [], footer, children }: Props) {
  const { site } = useSettings()
  const image = site.home.studio_image || site.home.hero_image

  return (
    <section className="grid bg-bone lg:min-h-screen lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="grain relative flex flex-col justify-end overflow-hidden bg-ink pb-10 pt-32 text-bone sm:pb-14 lg:pb-16 lg:pt-40">
        {image && (
          <div className="absolute inset-0" aria-hidden="true">
            <img src={image} alt="" className="h-full w-full object-cover opacity-30" />
            <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/75 to-ink/35" />
          </div>
        )}

        <div className="relative animate-rise px-5 sm:px-8 lg:px-12 xl:px-20">
          <p className="eyebrow text-brass">{eyebrow}</p>
          <h1 className="mt-5 max-w-xl font-display text-[clamp(2.5rem,5vw,4.4rem)] font-extrabold leading-[0.95] tracking-[-0.04em]">
            {title}
            {script && (
              <span className="ml-3 inline-block font-script text-[0.7em] font-normal tracking-normal text-brass">
                {script}
              </span>
            )}
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-bone/65">{description}</p>

          {points.length > 0 && (
            <ol className="mt-10 hidden max-w-md border-t border-bone/15 sm:block">
              {points.map((point, index) => (
                <li key={point} className="flex items-baseline gap-5 border-b border-bone/15 py-4">
                  <span className="font-mono text-[11px] tracking-[0.18em] text-brass">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="text-[15px] text-bone/80">{point}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>

      <div className="flex items-center justify-center px-5 py-12 sm:px-8 sm:py-16 lg:pb-16 lg:pt-36">
        <div className="w-full max-w-sm animate-rise [animation-delay:120ms]">
          {children}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-ink/10 pt-5">
            {footer ?? <span />}
            <Link
              to="/"
              className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink/45 transition-colors hover:text-ink"
            >
              ← Volver al sitio
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}
