import { Link, useLocation } from 'react-router-dom'
import { PageHero } from '../components/PageHero'
import { useSettings } from '../context/SettingsContext'
import type { SiteConfig } from '../data/site'
import type { LegalPageContent } from '../types'

type PageMeta = { eyebrow: string; title: string; script: string }

const pageMeta: Record<string, PageMeta> = {
  '/aviso-legal': { eyebrow: 'Legal', title: 'Aviso', script: 'legal' },
  '/privacidad': { eyebrow: 'Legal', title: 'Política de', script: 'privacidad' },
  '/terminos-puntos': { eyebrow: 'Programa de puntos', title: 'Términos del', script: 'programa' },
}

function replaceTokens(text: string, site: SiteConfig) {
  return text
    .replaceAll('{{name}}', site.name)
    .replaceAll('{{legal_name}}', site.legalName)
    .replaceAll('{{email}}', site.email)
    .replaceAll('{{phone}}', site.phone)
    .replaceAll('{{address}}', site.address)
    .replaceAll('{{city}}', site.city)
    .replaceAll('{{cancellation_hours}}', String(site.cancellationHours))
    .replaceAll('{{points_per_quetzal}}', String(site.pointsPerQuetzal))
    .replaceAll('{{points_example_150}}', String(150 * site.pointsPerQuetzal))
}

function mapContent(site: SiteConfig): Record<string, LegalPageContent> {
  return {
    '/aviso-legal': site.legal.aviso,
    '/privacidad': site.legal.privacidad,
    '/terminos-puntos': site.legal.terminos,
  }
}

export function Legal() {
  const { pathname } = useLocation()
  const { site } = useSettings()
  const meta = pageMeta[pathname] ?? pageMeta['/aviso-legal']
  const content = mapContent(site)[pathname] ?? site.legal.aviso
  const intro = replaceTokens(content.intro, site)
  const blocks = content.blocks.map((block) => ({
    heading: replaceTokens(block.heading, site),
    body: block.body.map((paragraph) => replaceTokens(paragraph, site)),
  }))

  return (
    <>
      <PageHero eyebrow={meta.eyebrow} title={meta.title} script={meta.script} description={intro} />

      <section className="bg-bone py-14 sm:py-20">
        <div className="container-x grid gap-10 lg:grid-cols-[220px_1fr]">
          <aside className="h-fit lg:sticky lg:top-28">
            <p className="eyebrow mb-3">En esta página</p>
            <nav className="space-y-2 border-l border-ink/15 pl-3">
              {blocks.map((block) => (
                <p key={block.heading} className="text-sm text-ink/55">
                  {block.heading}
                </p>
              ))}
            </nav>

            <Link to="/" className="mt-8 inline-block font-mono text-[10px] uppercase tracking-[0.16em] text-ink/45 hover:text-ink">
              ← Volver al inicio
            </Link>
          </aside>

          <div className="max-w-2xl">
            {blocks.map((block) => (
              <div key={block.heading} className="mb-9 border-b border-ink/10 pb-9 last:border-0">
                <h2 className="font-display text-xl font-extrabold tracking-tight">{block.heading}</h2>
                <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-ink/65">
                  {block.body.map((paragraph, i) => (
                    <p key={`${block.heading}-${i}`}>{paragraph}</p>
                  ))}
                </div>
              </div>
            ))}

            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink/35">
              Última actualización: noviembre de 2026 · {site.legalName}
            </p>
          </div>
        </div>
      </section>
    </>
  )
}
