import type { ReactNode } from 'react'
import { Reveal } from './Reveal'
import { useSettings } from '../context/SettingsContext'
import { fillTokens } from '../data/site'
import type { SitePageKey } from '../types'

type Props = {
  eyebrow: string
  title: ReactNode
  script?: string
  description?: string
  image?: string
  children?: ReactNode
  /** Bloque a la derecha del título en desktop; en mobile queda debajo del texto. */
  aside?: ReactNode
}

export function PageHero({ eyebrow, title, script, description, image, children, aside }: Props) {
  return (
    <header className={`relative overflow-hidden bg-ink pt-32 text-bone sm:pb-20 sm:pt-40 ${aside ? 'pb-10' : 'pb-16'}`}>
      {image && (
        <div className="absolute inset-0">
          <img src={image} alt="" className="h-full w-full object-cover opacity-25" />
          <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/70 to-ink/40" />
        </div>
      )}

      <div className="container-x relative">
        <Reveal>
          <div className={aside ? 'grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-end' : undefined}>
            <div>
              {eyebrow && <p className="eyebrow text-brass">{eyebrow}</p>}
              <h1 className="mt-6 max-w-4xl font-display text-headline font-extrabold text-bone">
                {title}
                {script && (
                  <span className="ml-3 inline-block font-script text-[0.66em] font-normal tracking-normal text-brass">
                    {script}
                  </span>
                )}
              </h1>
              {description && (
                <p className={`mt-6 max-w-xl text-[15px] leading-relaxed text-bone/60 ${aside ? 'hidden sm:block' : ''}`}>
                  {description}
                </p>
              )}
              {children && <div className={aside ? 'mt-6 sm:mt-9' : 'mt-9'}>{children}</div>}
            </div>
            {aside}
          </div>
        </Reveal>
      </div>
    </header>
  )
}

/**
 * Encabezado de una página interna con el contenido de la configuración
 * (Admin → Marca y contacto → Páginas).
 */
export function SitePageHero({ page, children }: { page: SitePageKey; children?: ReactNode }) {
  const { site } = useSettings()
  const hero = site.pages.heroes[page]
  const t = (text: string) => fillTokens(text, site)

  return (
    <PageHero
      eyebrow={t(hero.eyebrow)}
      title={t(hero.title)}
      script={t(hero.script) || undefined}
      description={t(hero.description) || undefined}
      image={hero.image || undefined}
    >
      {children}
    </PageHero>
  )
}
