import { Link } from 'react-router-dom'
import { ArrowRightIcon } from '@heroicons/react/24/outline'
import { api } from '../lib/api'
import { durationLabel, formatMoney } from '../lib/format'
import { useAsync } from '../lib/useAsync'
import { SitePageHero } from '../components/PageHero'
import { Reveal } from '../components/Reveal'
import { useSettings } from '../context/SettingsContext'
import { waLink } from '../data/site'

export function Services() {
  const { site } = useSettings()
  const { data, loading, error } = useAsync(() => api.services())
  const services = data?.data ?? []

  // Grupos según las categorías de Admin → Servicios. Lo que no tiene categoría
  // (o la tiene oculta) va al final, en "Otros".
  const categories = data?.categories ?? []
  const visibleIds = new Set(categories.map((category) => category.id))
  const groups = [
    ...categories.map((category) => ({
      key: String(category.id),
      label: category.name,
      note: category.description ?? '',
      items: services.filter((service) => service.category_id === category.id),
    })),
    {
      key: 'otros',
      label: categories.length ? 'Otros' : '',
      note: '',
      items: services.filter((service) => service.category_id === null || !visibleIds.has(service.category_id)),
    },
  ].filter((group) => group.items.length > 0)

  return (
    <>
      <SitePageHero page="services">
        <Link to="/reservar" className="btn-brass">
          Reservar cita
          <ArrowRightIcon className="h-3.5 w-3.5" />
        </Link>
      </SitePageHero>

      <section className="bg-bone py-16 sm:py-20">
        <div className="container-x">
          {loading && (
            <div className="space-y-3">
              {Array.from({ length: 6 }).map((_, index) => (
                <div key={index} className="h-16 animate-pulse bg-ink/5" />
              ))}
            </div>
          )}

          {error && (
            <div className="border border-red-900/20 bg-red-50 p-6 text-sm text-red-800">
              No pudimos cargar la carta ({error}). Revisá que la API esté corriendo.
            </div>
          )}

          {!loading && !error && services.length === 0 && (
            <p className="text-sm text-ink/50">Todavía no hay servicios cargados.</p>
          )}

          {groups.map(({ items, ...group }, groupIndex) => {
            return (
              <div key={group.key} className={groupIndex > 0 ? 'mt-16' : ''}>
                <Reveal>
                  {group.label && (
                    <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-ink/20 pb-3">
                      <h2 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
                        {group.label}
                      </h2>
                      {group.note && (
                        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink/45">{group.note}</p>
                      )}
                    </div>
                  )}
                </Reveal>

                <div>
                  {items.map((service, index) => (
                    <Reveal key={service.id} delay={index * 45}>
                      <Link
                        to={`/reservar?service=${service.slug}`}
                        className="group grid grid-cols-[auto_1fr_auto] items-center gap-4 border-b border-ink/10 py-5 transition-colors hover:bg-paper sm:grid-cols-[auto_1fr_auto_auto_auto] sm:gap-8 sm:px-3"
                      >
                        <span className="font-mono text-[10px] text-brass">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <div>
                          <h3 className="font-display text-lg font-semibold leading-tight sm:text-xl">
                            {service.name}
                          </h3>
                          <p className="mt-1 max-w-xl text-sm leading-relaxed text-ink/50">
                            {service.description}
                          </p>
                        </div>
                        <span className="hidden font-mono text-[10px] uppercase tracking-[0.14em] text-ink/40 sm:block">
                          {durationLabel(service.duration_min)}
                        </span>
                        <div className="text-right">
                          <p className="font-mono text-sm">{formatMoney(service.price_cents)}</p>
                          <p className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-brass">
                            +{Math.floor(service.price_cents / 100) * site.pointsPerQuetzal} pts
                          </p>
                        </div>
                        <ArrowRightIcon className="hidden h-4 w-4 text-ink/30 transition-all group-hover:translate-x-1 group-hover:text-ink sm:block" />
                      </Link>
                    </Reveal>
                  ))}
                </div>
              </div>
            )
          })}

          <Reveal>
            <div className="mt-16 grid gap-6 border border-ink/15 bg-paper p-6 sm:p-8 lg:grid-cols-[1fr_auto] lg:items-center">
              <div>
                <p className="eyebrow text-brass">Programa de puntos</p>
                <h2 className="mt-3 font-display text-2xl font-extrabold tracking-tight">
                  Cada corte suma. Literalmente.
                </h2>
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink/60">
                  Ganás {site.pointsPerQuetzal} {site.pointsPerQuetzal === 1 ? 'punto' : 'puntos'} por cada
                  quetzal en servicios. Al terminar tu corte, el barbero escanea tu QR y los puntos caen en tu
                  cuenta. Cuando juntés suficientes, los canjeás por premios en el studio.
                </p>
              </div>
              <Link to="/cuenta" className="btn-solid shrink-0">
                Ver mis puntos
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </Link>
            </div>
          </Reveal>

          <Reveal>
            <div className="mt-10 flex flex-wrap items-center justify-between gap-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink/45">
                Aceptamos efectivo, tarjeta y transferencia · Propina opcional
              </p>
              <div className="flex gap-2">
                <Link to="/reservar" className="btn-solid text-[9px]">
                  Reservar
                </Link>
                {site.whatsapp && (
                  <a
                    href={waLink(site.whatsapp, `Hola ${site.name}, tengo una duda sobre los servicios.`)}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-outline text-[9px]"
                  >
                    Preguntar por WhatsApp
                  </a>
                )}
              </div>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  )
}
