import { Link } from 'react-router-dom'
import { ArrowRightIcon } from '@heroicons/react/24/outline'
import { api } from '../lib/api'
import { useAsync } from '../lib/useAsync'
import { useSettings } from '../context/SettingsContext'
import { SitePageHero } from '../components/PageHero'
import { Reveal } from '../components/Reveal'
import { Stars } from '../components/Stars'

export function Team() {
  const { site } = useSettings()
  const { data, loading } = useAsync(() => api.barbers())
  const barbers = data?.data ?? []

  return (
    <>
      <SitePageHero page="team">
        <Link to="/reservar" className="btn-brass">
          Elegir mi barbero
          <ArrowRightIcon className="h-3.5 w-3.5" />
        </Link>
      </SitePageHero>

      <section className="bg-bone py-16 sm:py-24">
        <div className="container-x space-y-16 sm:space-y-24">
          {loading &&
            Array.from({ length: 2 }).map((_, index) => (
              <div key={index} className="grid animate-pulse gap-8 lg:grid-cols-2">
                <div className="aspect-[4/5] bg-ink/5" />
                <div className="space-y-4">
                  <div className="h-8 w-2/3 bg-ink/5" />
                  <div className="h-24 bg-ink/5" />
                </div>
              </div>
            ))}

          {barbers.map((barber, index) => (
            <Reveal key={barber.id}>
              <article
                className={`grid items-center gap-8 lg:grid-cols-12 ${
                  index % 2 === 1 ? 'lg:[&>figure]:order-2' : ''
                }`}
              >
                <figure className="lg:col-span-5">
                  <div className="relative aspect-[4/5] overflow-hidden bg-concrete/20">
                    <img
                      src={barber.photo_url}
                      alt={barber.name}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute left-4 top-4 bg-bone/90 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.18em]">
                      Silla {String(index + 1).padStart(2, '0')}
                    </span>
                  </div>
                </figure>

                <div className="lg:col-span-6 lg:col-start-7">
                  <p className="eyebrow text-brass">{barber.title}</p>
                  {barber.rating_avg ? (
                    <p className="mt-2 flex items-center gap-2 text-xs text-ink/55">
                      <Stars value={barber.rating_avg} />
                      {barber.rating_avg.toFixed(1)} · {barber.rating_count} reseña{barber.rating_count === 1 ? '' : 's'}
                    </p>
                  ) : null}
                  <h2 className="mt-3 font-display text-4xl font-extrabold tracking-tight sm:text-5xl">
                    {barber.name}
                  </h2>
                  <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-ink/65">{barber.bio}</p>

                  <dl className="mt-8 grid grid-cols-2 gap-4 border-y border-ink/12 py-5">
                    <div>
                      <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink/40">
                        Especialidad
                      </dt>
                      <dd className="mt-1 text-sm">{barber.title.split('·')[1]?.trim() ?? 'Corte general'}</dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink/40">
                        Instagram
                      </dt>
                      <dd className="mt-1 text-sm">
                        <a
                          href={
                            barber.instagram.startsWith('http')
                              ? barber.instagram
                              : barber.instagram.startsWith('@')
                                ? `https://www.instagram.com/${barber.instagram.slice(1)}`
                                : site.instagram
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="link-underline"
                        >
                          {barber.instagram || site.instagramHandle}
                        </a>
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-7 flex flex-wrap gap-2">
                    <Link to={`/reservar?barber=${barber.slug}`} className="btn-solid">
                      Reservar con {barber.name.split(' ')[0]}
                      <ArrowRightIcon className="h-3.5 w-3.5" />
                    </Link>
                    <Link to="/servicios" className="btn-outline">
                      Ver precios
                    </Link>
                  </div>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </section>
    </>
  )
}
