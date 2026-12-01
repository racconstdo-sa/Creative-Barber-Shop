import { useEffect, useState } from 'react'
import { XMarkIcon } from '@heroicons/react/24/outline'
import { api } from '../lib/api'
import { useAsync } from '../lib/useAsync'
import { SitePageHero } from '../components/PageHero'
import { useSettings } from '../context/SettingsContext'
import { fillTokens } from '../data/site'
import { Reveal } from '../components/Reveal'

export function Gallery() {
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  const { data } = useAsync(() => api.gallery())

  const { site } = useSettings()
  const gallery = (data?.data ?? []).map((item, index) => ({
    src: item.image_url,
    caption: item.caption ?? `Archivo ${String(index + 1).padStart(2, '0')}`,
    tag: item.tag ?? '',
  }))

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenIndex(null)
      if (openIndex === null) return
      if (event.key === 'ArrowRight') setOpenIndex((current) => ((current ?? 0) + 1) % gallery.length)
      if (event.key === 'ArrowLeft') {
        setOpenIndex((current) => ((current ?? 0) - 1 + gallery.length) % gallery.length)
      }
    }

    window.addEventListener('keydown', onKey)
    document.body.style.overflow = openIndex !== null ? 'hidden' : ''
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [openIndex])

  const current = openIndex !== null ? gallery[openIndex] : null

  return (
    <>
      <SitePageHero page="gallery" />

      <section className="bg-bone py-16 sm:py-20">
        <div className="container-x">
          <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {gallery.map((item, index) => (
              <Reveal key={item.caption} delay={(index % 3) * 70}>
                <button
                  type="button"
                  onClick={() => setOpenIndex(index)}
                  className="group block w-full text-left"
                >
                  <div className={`overflow-hidden bg-concrete/20 ${index % 5 === 0 ? 'aspect-[4/5]' : 'aspect-square'}`}>
                    <img
                      src={item.src}
                      alt={item.caption}
                      loading="lazy"
                      className="h-full w-full object-cover grayscale transition-all duration-700 ease-smooth group-hover:scale-[1.03] group-hover:grayscale-0"
                    />
                  </div>
                  <div className="flex items-baseline justify-between gap-3 pt-3">
                    <p className="text-sm">{item.caption}</p>
                    <span className="font-mono text-[10px] text-brass">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                  </div>
                </button>
              </Reveal>
            ))}
          </div>

          {data && gallery.length === 0 && <p className="text-sm text-ink/50">Todavía no hay fotos en el archivo.</p>}

          {site.pages.gallery_footer && gallery.length > 0 && (
            <p className="mt-14 font-mono text-[10px] uppercase tracking-[0.18em] text-ink/40">
              {fillTokens(site.pages.gallery_footer, site, { photos: String(gallery.length) })}
            </p>
          )}
        </div>
      </section>

      {current && (
        <div
          className="fixed inset-0 z-[70] flex flex-col bg-ink/97 p-4 text-bone sm:p-8"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex items-center justify-between gap-4 pb-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-bone/60">
              {String((openIndex ?? 0) + 1).padStart(2, '0')} / {gallery.length}{current.tag ? ` · ${current.tag}` : ''}
            </p>
            <button
              type="button"
              onClick={() => setOpenIndex(null)}
              className="flex h-10 w-10 items-center justify-center border border-bone/25 transition-colors hover:bg-bone hover:text-ink"
              aria-label="Cerrar"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>

          <div className="flex min-h-0 flex-1 items-center justify-center">
            <img src={current.src} alt={current.caption} className="max-h-full max-w-full object-contain" />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-4">
            <p className="text-sm text-bone/80">{current.caption}</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setOpenIndex(((openIndex ?? 0) - 1 + gallery.length) % gallery.length)}
                className="btn-outline-light text-[9px]"
              >
                ← Anterior
              </button>
              <button
                type="button"
                onClick={() => setOpenIndex(((openIndex ?? 0) + 1) % gallery.length)}
                className="btn-outline-light text-[9px]"
              >
                Siguiente →
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
