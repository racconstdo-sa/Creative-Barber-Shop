import { Link } from 'react-router-dom'
import {
  ArrowRightIcon,
  ClockIcon,
  MapPinIcon,
  PhoneIcon,
} from '@heroicons/react/24/outline'
import { fillTokens, waLink } from '../data/site'
import { useSettings } from '../context/SettingsContext'
import { SitePageHero } from '../components/PageHero'
import { Reveal } from '../components/Reveal'

export function Contact() {
  const { site } = useSettings()
  const photo = site.pages.contact_photo
  const tips = site.pages.contact_tips
  const t = (text: string) => fillTokens(text, site)

  return (
    <>
      <SitePageHero page="contact">
        <div className="flex flex-wrap gap-3">
          <a href={site.mapsUrl} target="_blank" rel="noreferrer" className="btn-brass">
            Abrir en Google Maps
            <ArrowRightIcon className="h-3.5 w-3.5" />
          </a>
          {site.whatsapp && (
            <a href={waLink(site.whatsapp, `Hola ${site.name}, quiero preguntar por un turno.`)} target="_blank" rel="noreferrer" className="btn-outline-light">
              Escribir por WhatsApp
            </a>
          )}
        </div>
      </SitePageHero>

      <section className="bg-bone py-16 sm:py-24">
        <div className="container-x grid gap-12 lg:grid-cols-[1fr_1.1fr]">
          <Reveal>
            <p className="eyebrow text-brass">La dirección</p>
            <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
              {site.address}
              <span className="mt-1 block font-script text-[0.8em] font-normal tracking-normal text-ink/60">
                {site.city}
              </span>
            </h2>

            <div className="mt-8 border-t border-ink/12 pt-6">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink/40">Horarios</p>
              <ul className="mt-3">
                {site.hoursList.map((item) => (
                  <li
                    key={item.day}
                    className="flex items-baseline justify-between border-b border-ink/10 py-2.5 text-sm"
                  >
                    <span className="text-ink/60">{item.day}</span>
                    <span className="font-mono text-[11px]">{item.value}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 flex items-center gap-2 text-[11px] leading-relaxed text-ink/45">
                <ClockIcon className="h-3.5 w-3.5 shrink-0" />
                Último turno 45 minutos antes del cierre. Los feriados avisamos por Instagram.
              </p>
            </div>

            <div className="mt-8 flex flex-col gap-2 border-t border-ink/12 pt-6 text-sm">
              <a href={`tel:${site.phoneRaw}`} className="flex items-center gap-2.5 font-medium hover:text-brass">
                <PhoneIcon className="h-4 w-4 text-brass" />
                {site.phone}
              </a>
              <a href={`mailto:${site.email}`} className="flex items-center gap-2.5 text-ink/70 hover:text-ink">
                <span className="w-4 text-center font-mono text-[10px] text-brass">@</span>
                {site.email}
              </a>
              <p className="flex items-center gap-2.5 text-ink/60">
                <MapPinIcon className="h-4 w-4 text-brass" />
                14.6260, -90.5180
              </p>
            </div>

            <div className="mt-8 flex flex-wrap gap-2">
              <a href={site.wazeUrl} target="_blank" rel="noreferrer" className="btn-outline text-[9px]">
                Waze
              </a>
              <a href={site.instagram} target="_blank" rel="noreferrer" className="btn-outline text-[9px]">
                {site.instagramHandle}
              </a>
              <Link to="/reservar" className="btn-solid text-[9px]">
                Reservar turno
              </Link>
            </div>
          </Reveal>

          {photo.image && (
            <Reveal delay={100}>
              <div className="relative overflow-hidden bg-ink">
                <img src={photo.image} alt={site.name} className="aspect-[4/5] w-full object-cover opacity-90" loading="lazy" />
                <div className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/10 to-transparent" />
                {(photo.script || photo.text) && (
                  <div className="absolute inset-x-0 bottom-0 p-6 text-bone">
                    {photo.script && <p className="font-script text-4xl leading-none text-brass">{t(photo.script)}</p>}
                    {photo.text && <p className="mt-2 max-w-xs text-sm leading-relaxed text-bone/70">{t(photo.text)}</p>}
                  </div>
                )}
              </div>
            </Reveal>
          )}
        </div>

        <div className="container-x mt-16 grid gap-6 border-t border-ink/12 pt-10 sm:grid-cols-3">
          {tips.map((item, index) => (
            <div key={index}>
              <p className="font-display text-base font-semibold">{t(item.title)}</p>
              <p className="mt-2 text-sm leading-relaxed text-ink/50">{t(item.text)}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-ink py-16 text-bone sm:py-20">
        <div className="container-x flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow text-brass">¿Sin cita?</p>
            <h2 className="mt-4 max-w-xl font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
              También te atendemos.
              <span className="mt-1 block font-script text-[0.72em] font-normal tracking-normal text-brass">
                pero con reserva no hacés cola
              </span>
            </h2>
          </div>
          <Link to="/reservar" className="btn-brass shrink-0">
            Reservar mi corte
            <ArrowRightIcon className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>
    </>
  )
}
