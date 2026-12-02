import { Fragment } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRightIcon } from '@heroicons/react/24/outline'
import { api } from '../lib/api'
import { formatMoney, durationLabel } from '../lib/format'
import { useAsync } from '../lib/useAsync'
import { defaultHomeButtons, fillTokens } from '../data/site'
import { Marquee } from '../components/Marquee'
import { Reveal } from '../components/Reveal'
import { SectionHeading } from '../components/SectionHeading'
import { ProductCard } from '../components/ProductCard'
import { Stars } from '../components/Stars'
import { useSettings } from '../context/SettingsContext'
import type { HomeButtonKey, Product } from '../types'

/** Texto con saltos de línea (escritos en el panel) convertidos en <br />. */
function Lines({ text }: { text: string }) {
  const lines = text.split('\n')
  return (
    <>
      {lines.map((line, index) => (
        <Fragment key={index}>
          {index > 0 && <br />}
          {line}
        </Fragment>
      ))}
    </>
  )
}

/**
 * Página principal. Todo el contenido (textos, fotos, datos de contacto y
 * horarios) viene de la configuración: Admin → Marca y contacto.
 * Lo que quede vacío en el panel no se muestra.
 */
export function Home() {
  const { site } = useSettings()
  const home = site.home
  const t = (text: string) => fillTokens(text, site)
  const btn = (key: HomeButtonKey) => t(home.buttons[key]?.trim() || defaultHomeButtons[key])

  const { data: services } = useAsync(() => api.services())
  const { data: barbers } = useAsync(() => api.barbers())
  const { data: products } = useAsync(() => api.products())
  const { data: galleryData } = useAsync(() => api.gallery())
  const { data: reviewsData } = useAsync(() => api.reviews())
  const reviews = (reviewsData?.data ?? []).slice(0, 6)

  const featured = services?.featured?.slice(0, 3) ?? []
  const shopItems = (products?.data ?? []) as Product[]
  const barberItems = barbers?.data ?? []
  const archiveItems = (galleryData?.data ?? []).slice(0, 6).map((item, index) => ({
    src: item.image_url,
    caption: item.caption ?? `Archivo ${String(index + 1).padStart(2, '0')}`,
  }))

  const badges = home.hero_badges.map(t).filter(Boolean)
  const marquee = home.marquee.map(t).filter(Boolean)
  const stats = home.studio_stats.filter((s) => s.value || s.label || s.detail)

  // Las secciones de catálogo se ocultan si ya cargaron y no hay nada que mostrar.
  const showServices = !services || featured.length > 0
  const showArchive = !galleryData || archiveItems.length > 0
  const showTeam = !barbers || barberItems.length > 0
  const showShop = site.shopOpen && (!products || shopItems.length > 0)

  return (
    <>
      {/* HERO */}
      <section className="relative flex min-h-[100svh] flex-col justify-end overflow-hidden bg-ink text-bone">
        {home.hero_image && (
          <div className="absolute inset-0">
            <img src={home.hero_image} alt="" className="h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/55 to-ink/35" />
            <div className="absolute inset-0 bg-gradient-to-r from-ink/70 via-transparent to-transparent" />
          </div>
        )}

        <div className="container-x relative z-10 pb-10 pt-32">
          {home.hero_eyebrow && (
            <div className="flex items-center gap-3">
              <span className="h-1.5 w-1.5 rounded-full bg-brass" />
              <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-bone/70">{t(home.hero_eyebrow)}</p>
            </div>
          )}

          <div className="relative mt-6">
            <h1 className="font-display text-[clamp(3.6rem,11.5vw,10rem)] font-extrabold leading-[0.84] tracking-tightest text-bone">
              <Lines text={t(home.hero_title || site.name)} />
            </h1>
            {site.scriptAccent && (
              <span className="pointer-events-none absolute -bottom-2 right-2 rotate-[-7deg] font-script text-[clamp(2rem,5vw,4.2rem)] leading-none text-brass sm:bottom-6">
                {site.scriptAccent}
              </span>
            )}
          </div>

          <div className="mt-10 flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <Link to="/reservar" className="btn-brass">
                {btn('hero_primary')}
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </Link>
              <Link to="/servicios" className="btn-outline-light">
                {btn('hero_secondary')}
              </Link>
            </div>
            {home.hero_text && <p className="max-w-xs text-sm leading-relaxed text-bone/60">{t(home.hero_text)}</p>}
          </div>

          {badges.length > 0 && (
            <div className="mt-10 grid gap-4 border-t border-bone/20 pt-5 sm:grid-cols-3">
              {badges.map((badge, index) => (
                <div key={index} className="flex items-baseline gap-3">
                  <span className="font-mono text-[10px] text-brass">{String(index + 1).padStart(2, '0')}</span>
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-bone/60">{badge}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {home.hero_side_label && (
          <span className="absolute right-5 top-1/2 hidden -translate-y-1/2 rotate-90 font-mono text-[9px] uppercase tracking-[0.5em] text-bone/40 lg:block">
            {t(home.hero_side_label)}
          </span>
        )}
      </section>

      <Marquee items={marquee} />

      {/* EL STUDIO */}
      <section className="grain relative overflow-hidden bg-bone py-20 sm:py-28">
        <div className="container-x">
          <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
            {home.studio_image && (
              <Reveal className="lg:col-span-5">
                <div className="relative">
                  <div className="aspect-[4/5] overflow-hidden bg-concrete/20">
                    <img src={home.studio_image} alt={site.name} className="h-full w-full object-cover" loading="lazy" />
                  </div>
                  {(home.studio_badge_title || home.studio_badge_text) && (
                    <div className="absolute -bottom-5 -right-4 hidden bg-brass px-5 py-4 text-ink sm:block">
                      {home.studio_badge_title && <p className="font-script text-3xl leading-none">{t(home.studio_badge_title)}</p>}
                      {home.studio_badge_text && (
                        <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.2em]">{t(home.studio_badge_text)}</p>
                      )}
                    </div>
                  )}
                </div>
              </Reveal>
            )}

            <div className={home.studio_image ? 'lg:col-span-6 lg:col-start-7' : 'lg:col-span-8'}>
              <Reveal>
                <SectionHeading index="01" label={t(home.studio_label)} title={<Lines text={t(home.studio_title)} />} />
              </Reveal>

              {home.studio_body && (
                <Reveal delay={80}>
                  <p className="mt-6 whitespace-pre-line text-[15px] leading-relaxed text-ink/65">{t(home.studio_body)}</p>
                </Reveal>
              )}

              {stats.length > 0 && (
                <Reveal delay={140}>
                  <div className="mt-10 divide-y divide-ink/12 border-y border-ink/12">
                    {stats.map((stat, index) => (
                      <div key={index} className="flex items-baseline gap-6 py-4">
                        <p className="w-16 shrink-0 font-display text-3xl font-extrabold tracking-tight text-brass">
                          {t(stat.value)}
                        </p>
                        <div>
                          <p className="font-mono text-[10px] uppercase tracking-[0.18em]">{t(stat.label)}</p>
                          <p className="mt-1 text-sm text-ink/50">{t(stat.detail)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </Reveal>
              )}

              <Reveal delay={200}>
                <Link to="/equipo" className="btn-outline mt-9">
                  {btn('studio')}
                  <ArrowRightIcon className="h-3.5 w-3.5" />
                </Link>
              </Reveal>
            </div>
          </div>
        </div>
      </section>

      {/* LA CARTA */}
      {showServices && (
        <section className="bg-ink py-20 text-bone sm:py-28">
          <div className="container-x">
            <Reveal>
              <SectionHeading
                light
                index="02"
                label={t(home.services_label)}
                title={<Lines text={t(home.services_title)} />}
                script={t(home.services_script) || undefined}
                description={t(home.services_description) || undefined}
              />
            </Reveal>

            <div className="mt-14 border-t border-bone/15">
              {featured.map((service, index) => (
                <Reveal key={service.id} delay={index * 70}>
                  <Link
                    to={`/reservar?service=${service.slug}`}
                    className="group grid grid-cols-[auto_1fr_auto] items-center gap-5 border-b border-bone/15 px-3 py-7 transition-colors duration-300 hover:bg-bone hover:text-ink sm:grid-cols-[auto_1fr_auto_auto_auto] sm:gap-8 sm:px-6"
                  >
                    <span className="font-mono text-[11px] text-brass group-hover:text-ink/50">
                      {String(index + 1).padStart(2, '0')}
                    </span>

                    <div>
                      <h3 className="font-display text-xl font-semibold leading-tight sm:text-2xl">{service.name}</h3>
                      <p className="mt-1 max-w-md text-sm leading-relaxed opacity-50">{service.description}</p>
                    </div>

                    <span className="hidden font-mono text-[10px] uppercase tracking-[0.16em] opacity-50 sm:block">
                      {durationLabel(service.duration_min)}
                    </span>

                    <span className="font-mono text-sm tracking-wide">{formatMoney(service.price_cents)}</span>

                    <ArrowRightIcon className="h-4 w-4 -rotate-45 opacity-40 transition-all duration-300 group-hover:rotate-0 group-hover:opacity-100" />
                  </Link>
                </Reveal>
              ))}
            </div>

            <Reveal delay={120}>
              <div className="mt-9 flex flex-wrap items-center gap-3">
                <Link to="/reservar" className="btn-brass">
                  {btn('services_primary')}
                  <ArrowRightIcon className="h-3.5 w-3.5" />
                </Link>
                <Link to="/servicios" className="btn-outline-light max-w-full whitespace-normal text-center">
                  {btn('services_secondary')}
                </Link>
              </div>
            </Reveal>
          </div>
        </section>
      )}

      {/* ARCHIVO (fotos desde Admin → Galería) */}
      {showArchive && (
        <section className="overflow-hidden bg-bone py-20 sm:py-28">
          <div className="container-x">
            <Reveal>
              <SectionHeading
                index="03"
                label={t(home.gallery_label)}
                title={<Lines text={t(home.gallery_title)} />}
                action={
                  <Link to="/galeria" className="btn-outline">
                    {btn('gallery')}
                    <ArrowRightIcon className="h-3.5 w-3.5" />
                  </Link>
                }
              />
            </Reveal>
          </div>

          <div className="mt-12 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-4 no-scrollbar sm:px-8 lg:px-12">
            {archiveItems.map((item, index) => (
              <Reveal
                key={`${item.src}-${index}`}
                delay={index * 60}
                className="w-[280px] shrink-0 snap-start sm:w-[360px] lg:w-[420px]"
              >
                <div className="group relative aspect-[4/5] overflow-hidden bg-concrete/20">
                  <img
                    src={item.src}
                    alt={item.caption}
                    loading="lazy"
                    className="h-full w-full object-cover grayscale transition-all duration-700 ease-smooth group-hover:scale-105 group-hover:grayscale-0"
                  />
                  <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-ink/85 to-transparent p-5 text-bone">
                    <p className="text-sm">{item.caption}</p>
                    <span className="font-mono text-[10px] text-brass">{String(index + 1).padStart(2, '0')}</span>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </section>
      )}

      {/* BARBEROS (desde Admin → Equipo) */}
      {showTeam && (
        <section className="bg-coal py-20 text-bone sm:py-28">
          <div className="container-x">
            <Reveal>
              <SectionHeading
                light
                index="04"
                label={t(home.team_label)}
                title={<Lines text={t(home.team_title)} />}
                description={t(home.team_description) || undefined}
                action={
                  <Link to="/equipo" className="btn-outline-light">
                    {btn('team')}
                    <ArrowRightIcon className="h-3.5 w-3.5" />
                  </Link>
                }
              />
            </Reveal>

            <div className="mt-12 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {barberItems.map((barber, index) => (
                <Reveal key={barber.id} delay={index * 60}>
                  <Link to={`/reservar?barber=${barber.slug}`} className="group block">
                    <div className="relative aspect-[3/4] overflow-hidden bg-bone/5">
                      {barber.photo_url && (
                        <img
                          src={barber.photo_url}
                          alt={barber.name}
                          loading="lazy"
                          className="h-full w-full object-cover grayscale transition-all duration-700 ease-smooth group-hover:scale-105 group-hover:grayscale-0"
                        />
                      )}
                      <span className="absolute left-3 top-3 font-mono text-[10px] text-bone/70">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                    </div>
                    <h3 className="mt-4 font-display text-lg font-semibold leading-tight">{barber.name}</h3>
                    <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.16em] text-bone/45">{barber.title}</p>
                  </Link>
                </Reveal>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* TIENDA (desde Admin → Tienda) */}
      {showShop && (
        <section className="bg-paper py-20 sm:py-28">
          <div className="container-x">
            <Reveal>
              <SectionHeading
                index="05"
                label={t(home.shop_label)}
                title={<Lines text={t(home.shop_title)} />}
                description={t(home.shop_description) || undefined}
                action={
                  <Link to="/tienda" className="btn-outline">
                    {btn('shop')}
                    <ArrowRightIcon className="h-3.5 w-3.5" />
                  </Link>
                }
              />
            </Reveal>

            <div className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
              {shopItems.slice(0, 3).map((product, index) => (
                <Reveal key={product.id} delay={index * 70}>
                  <ProductCard product={product} />
                </Reveal>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* UBICACIÓN */}
      <section className="bg-bone py-20 sm:py-28">
        <div className="container-x grid gap-12 lg:grid-cols-2">
          <Reveal>
            <SectionHeading index="06" label={t(home.location_label)} title={<Lines text={t(home.location_title)} />} />

            {(site.address || site.city) && (
              <div className="mt-8 space-y-1 border-t border-ink/12 pt-6 text-sm leading-relaxed">
                {site.address && <p className="font-medium">{site.address}</p>}
                {site.city && <p className="text-ink/60">{site.city}</p>}
              </div>
            )}

            {site.hours.length > 0 && (
              <div className="mt-8 max-w-sm">
                <p className="eyebrow mb-3">Horarios</p>
                <ul className="space-y-2">
                  {site.hours.map((item) => (
                    <li key={item.label} className="flex items-baseline justify-between border-b border-ink/10 pb-2 text-sm">
                      <span className="text-ink/60">{item.label}</span>
                      <span className="font-mono text-[11px]">{item.value}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-8 flex flex-wrap gap-2">
              {site.mapsUrl && (
                <a href={site.mapsUrl} target="_blank" rel="noreferrer" className="btn-outline text-[9px]">
                  Google Maps
                </a>
              )}
              {site.wazeUrl && (
                <a href={site.wazeUrl} target="_blank" rel="noreferrer" className="btn-outline text-[9px]">
                  Waze
                </a>
              )}
              {site.whatsapp && (
                <a
                  href={`https://wa.me/${site.whatsapp}?text=${encodeURIComponent(`Hola ${site.name}, quiero agendar una cita.`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-solid text-[9px]"
                >
                  WhatsApp
                </a>
              )}
            </div>

            {home.location_note && (
              <p className="mt-8 font-mono text-[10px] uppercase tracking-[0.16em] text-ink/45">{t(home.location_note)}</p>
            )}
          </Reveal>

          {home.location_image && (
            <Reveal delay={100} className="relative">
              <div className="relative h-full min-h-[380px] overflow-hidden bg-ink">
                <img src={home.location_image} alt={site.name} className="h-full w-full object-cover opacity-80" loading="lazy" />
                <div className="absolute inset-0 bg-gradient-to-t from-ink/80 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between p-6 text-bone">
                  <div>
                    {home.location_script && (
                      <p className="font-script text-4xl leading-none text-brass">{t(home.location_script)}</p>
                    )}
                    {home.location_caption && (
                      <p className="mt-2 font-mono text-[9px] uppercase tracking-[0.22em] text-bone/60">{t(home.location_caption)}</p>
                    )}
                  </div>
                  {home.location_coords && <span className="font-mono text-[10px] text-bone/50">{home.location_coords}</span>}
                </div>
              </div>
            </Reveal>
          )}
        </div>
      </section>

      {/* RESEÑAS (aprobadas en Admin → Reseñas) */}
      {reviews.length > 0 && (
        <section className="bg-paper py-20 sm:py-28">
          <div className="container-x">
            <Reveal>
              <SectionHeading index="07" label={t(home.reviews_label) || 'Reseñas'} title={<Lines text={t(home.reviews_title) || 'Lo que dicen'} />} />
            </Reveal>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {reviews.map((review, index) => (
                <Reveal key={review.id} delay={index * 60}>
                  <figure className="flex h-full flex-col border border-ink/12 bg-bone p-6">
                    <Stars value={review.rating} />
                    {review.comment && (
                      <blockquote className="mt-4 flex-1 text-[15px] leading-relaxed text-ink/75">“{review.comment}”</blockquote>
                    )}
                    <figcaption className="mt-5 font-mono text-[10px] uppercase tracking-[0.16em] text-ink/45">
                      {review.name}
                      {review.barber ? ` · con ${review.barber.name}` : ''}
                    </figcaption>
                  </figure>
                </Reveal>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* CTA FINAL */}
      <section className="relative overflow-hidden bg-ink py-24 text-bone sm:py-32">
        {home.cta_watermark && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="select-none font-display text-[24vw] font-extrabold uppercase leading-none tracking-tightest text-bone/[0.04]">
              {t(home.cta_watermark)}
            </span>
          </div>
        )}

        <div className="container-x relative">
          <Reveal>
            {home.cta_label && <p className="eyebrow text-brass">{t(home.cta_label)}</p>}
            <h2 className="mt-6 font-display text-[clamp(2.8rem,8vw,6.5rem)] font-extrabold leading-[0.9] tracking-tightest">
              <Lines text={t(home.cta_title)} />
              {home.cta_script && (
                <span className="ml-2 inline-block font-script text-[0.5em] font-normal tracking-normal text-brass">
                  {t(home.cta_script)}
                </span>
              )}
            </h2>

            <div className="mt-10 flex flex-wrap items-center gap-3">
              <Link to="/reservar" className="btn-brass">
                {btn('cta')}
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </Link>
              {site.phone && (
                <a href={`tel:${site.phoneRaw || site.phone}`} className="btn-outline-light">
                  {site.phone}
                </a>
              )}
            </div>

            {home.cta_note && (
              <p className="mt-8 font-mono text-[10px] uppercase tracking-[0.2em] text-bone/45">{t(home.cta_note)}</p>
            )}
          </Reveal>
        </div>
      </section>
    </>
  )
}
