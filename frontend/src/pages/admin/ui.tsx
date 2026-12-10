// Componentes y utilidades compartidos por las pestañas del admin.
import { forwardRef, useCallback, useEffect, useId, useRef, useState } from 'react'
import { useScrollFade } from '../../lib/useScrollFade'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDownIcon, ArrowPathIcon, ArrowUpIcon, CheckIcon, ChevronDownIcon, PhotoIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import { formatLongDate } from '../../lib/format'
import { DateInput, DateTimeInput } from '../../components/DateInput'
import { PhoneInput } from '../../components/PhoneInput'

export const dayLabels = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']

export function clampInt(value: string, min: number, max: number): number {
  const n = Math.round(Number(value))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min
}

export function Card({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="border border-bone/15 bg-white/[0.02] p-5 sm:p-6">
      <h2 className="font-display text-xl font-extrabold tracking-tight">{title}</h2>
      {description && <p className="mt-1 max-w-2xl text-xs leading-relaxed text-bone/40">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  )
}

export function SectionHeader({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-bone/15 pb-4">
      <div>
        <h2 className="font-display text-2xl font-extrabold tracking-tight">{title}</h2>
        <p className="mt-1 max-w-2xl text-xs leading-relaxed text-bone/40">{description}</p>
      </div>
      {action}
    </div>
  )
}

export function Field({
  label,
  value,
  onChange,
  type = 'text',
  required = false,
  placeholder,
  hint,
  min,
  max,
  step,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
  required?: boolean
  placeholder?: string
  hint?: string
  min?: number
  max?: number
  step?: string
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">{label}</span>
      {type === 'date' ? (
        <DateInput value={value} onChange={onChange} required={required} className="field-light" ariaLabel={label} />
      ) : type === 'datetime-local' ? (
        <DateTimeInput value={value} onChange={onChange} required={required} className="field-light" />
      ) : type === 'tel' ? (
        <PhoneInput value={value} onChange={onChange} required={required} className="field-light" />
      ) : (
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required={required}
        placeholder={placeholder}
        min={min}
        max={max}
        step={step}
        className="field-light"
      />
      )}
      {hint && <span className="mt-1 block text-[10px] leading-relaxed text-bone/30">{hint}</span>}
    </label>
  )
}

export function TextArea({
  label,
  value,
  onChange,
  rows = 3,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  rows?: number
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">{label}</span>
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={rows}
        className="field-light resize-y"
      />
    </label>
  )
}

export function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: Array<[string, string] | { value: string; label: string }>
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="field-light appearance-none [color-scheme:dark]"
      >
        {options.map((option) => {
          const [optionValue, optionLabel] = Array.isArray(option)
            ? option
            : [option.value, option.label]
          return (
            <option key={optionValue} value={optionValue} className="bg-ink text-bone">
              {optionLabel}
            </option>
          )
        })}
      </select>
    </label>
  )
}

export function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`inline-flex items-center gap-2.5 border px-3 py-2 font-mono text-[9px] uppercase tracking-[0.12em] transition-colors ${
        checked ? 'border-brass/60 text-brass' : 'border-bone/20 text-bone/40 hover:border-bone/40 hover:text-bone/70'
      }`}
    >
      <span
        className={`flex h-4 w-4 items-center justify-center border ${
          checked ? 'border-brass bg-brass text-ink' : 'border-bone/30'
        }`}
      >
        {checked && <CheckIcon className="h-3 w-3" />}
      </span>
      {label}
    </button>
  )
}

export function ImageField({
  label,
  value,
  onChange,
  purpose = 'general',
}: {
  label: string
  value: string
  onChange: (value: string) => void
  /** 'share' para fotos que se ven fuera del sitio (vista previa al compartir un enlace). */
  purpose?: 'general' | 'share'
}) {
  const { toast } = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)

  const upload = async (file: File | undefined) => {
    if (!file) return
    setUploading(true)
    try {
      const result = await api.admin.upload(file, purpose)
      onChange(result.url)
      toast('Imagen subida.')
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos subir la imagen.', 'error')
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div>
      <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">{label}</span>
      <div className="flex flex-wrap items-start gap-3">
        <div className="h-24 w-24 shrink-0 overflow-hidden border border-bone/15 bg-bone/5">
          {value ? (
            <img src={value} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-bone/25">
              <PhotoIcon className="h-6 w-6" />
            </div>
          )}
        </div>

        <div className="min-w-[220px] flex-1 space-y-2">
          <input
            type="text"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder="/media/foto.jpg o subí una imagen"
            className="field-light"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-2 border border-bone/25 px-3 py-2 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/60 transition-colors hover:border-brass hover:text-brass disabled:opacity-40"
            >
              <ArrowPathIcon className={`h-3.5 w-3.5 ${uploading ? 'animate-spin' : ''}`} />
              {uploading ? 'Subiendo…' : 'Subir imagen'}
            </button>
            {value && (
              <button
                type="button"
                onClick={() => onChange('')}
                className="font-mono text-[9px] uppercase tracking-[0.12em] text-bone/35 hover:text-bone"
              >
                Quitar
              </button>
            )}
            <span className="text-[10px] text-bone/25">JPG, PNG o WebP · máx. 4 MB</span>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => void upload(event.target.files?.[0])}
            className="hidden"
          />
        </div>
      </div>
    </div>
  )
}

export function FormActions({
  error,
  saving,
  onCancel,
}: {
  error: string | null
  saving: boolean
  onCancel: () => void
}) {
  return (
    <>
      {error && <p className="mt-4 border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={saving} className="btn-brass disabled:opacity-50">
          {saving ? 'Guardando…' : 'Guardar'}
          <CheckIcon className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={onCancel} className="btn-outline-light">
          Cancelar
        </button>
      </div>
    </>
  )
}

export function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="flex h-[46px] w-[46px] shrink-0 items-center justify-center border border-bone/20 text-bone/40 transition-colors hover:border-red-400 hover:text-red-300"
    >
      {children}
    </button>
  )
}

export function Tag({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'brass' }) {
  return (
    <span
      className={`border px-2 py-0.5 font-mono text-[8px] uppercase tracking-[0.12em] ${
        tone === 'brass' ? 'border-brass/40 text-brass' : 'border-bone/20 text-bone/35'
      }`}
    >
      {children}
    </span>
  )
}

export function LoadingRows() {
  return (
    <div className="space-y-2">
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className="h-16 animate-pulse bg-bone/5" />
      ))}
    </div>
  )
}

export function EmptyState({ text }: { text: string }) {
  return <p className="border border-bone/10 p-6 text-sm text-bone/45">{text}</p>
}

/* ------------------------------------------------------------------ */
/* Pestañas internas, secciones plegables y botones de scroll          */
/* ------------------------------------------------------------------ */

/**
 * Pestaña interna que se recuerda por página (solo en este navegador). Si lo guardado ya no es
 * una pestaña válida, o el navegador no deja leer el almacenamiento, arranca en la primera.
 */
export function useRememberedTab<K extends string>(storageKey: string, keys: readonly K[]): [K, (key: K) => void] {
  const fullKey = `cbs.admin.${storageKey}`
  const [value, setValue] = useState<K>(() => {
    try {
      const saved = localStorage.getItem(fullKey)
      if (saved && (keys as readonly string[]).includes(saved)) return saved as K
    } catch {
      // Sin almacenamiento (modo privado, bloqueado): se usa la primera.
    }
    return keys[0]
  })
  const change = (key: K) => {
    setValue(key)
    try {
      localStorage.setItem(fullKey, key)
    } catch {
      // No pasa nada: solo no se recuerda.
    }
  }
  return [value, change]
}

/**
 * Alto del encabezado fijo del sitio, para que lo que se pega al bajar quede justo debajo. Cambia
 * según el ancho (en celular el logo ocupa dos renglones) y cuando hay aviso arriba.
 */
export function useHeaderHeight(): number {
  const [height, setHeight] = useState(64)
  useEffect(() => {
    const header = document.querySelector('header')
    if (!header) return
    const update = () => setHeight(header.getBoundingClientRect().height)
    update()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    observer?.observe(header)
    window.addEventListener('resize', update)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [])
  return height
}

export type SubTab<K extends string> = { key: K; label: string; dirty?: boolean; alert?: boolean; count?: number }

/**
 * Pestañas internas de una página del admin. Quedan pegadas arriba al bajar y, en celular, se
 * desplazan de costado. `dirty` marca con un punto las que tienen cambios sin guardar.
 */
export function SubTabs<K extends string>({ tabs, value, onChange, label }: { tabs: SubTab<K>[]; value: K; onChange: (key: K) => void; label: string }) {
  const listRef = useRef<HTMLDivElement>(null)
  // Marca dónde empiezan las pestañas cuando no están pegadas (la tira en sí se mueve al pegarse).
  const anchorRef = useRef<HTMLDivElement>(null)
  const headerHeight = useHeaderHeight()
  useScrollFade(listRef, [tabs.length])

  // Al cambiar de pestaña en celular, la elegida queda a la vista dentro de la tira.
  useEffect(() => {
    const list = listRef.current
    const active = list?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (list && active) list.scrollLeft = active.offsetLeft - (list.clientWidth - active.clientWidth) / 2
  }, [value])

  const select = (key: K) => {
    onChange(key)
    // Si ya se había bajado (la tira está pegada), el contenido nuevo se muestra desde el principio.
    const anchor = anchorRef.current
    if (anchor && anchor.getBoundingClientRect().top < headerHeight) {
      window.scrollTo({ top: anchor.getBoundingClientRect().top + window.scrollY - headerHeight })
    }
  }

  return (
    <>
    <div ref={anchorRef} />
    <div className="sticky z-20 -mx-1 bg-ink/95 px-1 py-2 backdrop-blur" style={{ top: headerHeight }}>
      <div ref={listRef} role="tablist" aria-label={label} className="no-scrollbar flex gap-1 overflow-x-auto border-b border-bone/15">
        {tabs.map((tab) => {
          const active = tab.key === value
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => select(tab.key)}
              className={`relative -mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 font-mono text-[10px] uppercase tracking-[0.14em] transition-colors ${
                active ? 'border-brass text-brass' : 'border-transparent text-bone/45 hover:text-bone'
              }`}
            >
              {tab.label}
              {tab.count !== undefined && <span className={active ? 'text-brass/70' : 'text-bone/30'}>{tab.count}</span>}
              {tab.dirty && <span className="h-1.5 w-1.5 rounded-full bg-brass" aria-label="con cambios sin guardar" />}
              {tab.alert && <span className="h-1.5 w-1.5 rounded-full bg-red-400" aria-label="con alertas" />}
            </button>
          )
        })}
      </div>
    </div>
    </>
  )
}

/** Sección que se abre y se cierra, para formularios con muchos grupos. */
export function Collapsible({ title, hint, defaultOpen = false, children }: { title: string; hint?: string; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="border border-bone/15">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-bone/[0.03]"
      >
        <span>
          <span className="block font-mono text-[9px] uppercase tracking-[0.16em] text-brass">{title}</span>
          {hint && <span className="mt-1 block text-[11px] text-bone/35">{hint}</span>}
        </span>
        <ChevronDownIcon className={`h-4 w-4 shrink-0 text-bone/40 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="space-y-4 border-t border-bone/10 p-4">{children}</div>}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Listas con scroll propio, "cargar más" y ventana de detalle         */
/* ------------------------------------------------------------------ */

/**
 * Contenedor con scroll propio: la lista se desplaza adentro y la página queda quieta. Mide como
 * mucho ~65 % de la pantalla, así los filtros y el encabezado de la pestaña siguen a la vista.
 */
export const ScrollBox = forwardRef<HTMLDivElement, { children: ReactNode; className?: string; label?: string; size?: 'md' | 'sm' }>(function ScrollBox(
  { children, className = '', label, size = 'md' },
  ref,
) {
  // "sm": listas secundarias dentro de una tarjeta (Resumen, Caja), que no deberían pasar de ~6 filas.
  return (
    <div
      ref={ref}
      role="region"
      aria-label={label}
      tabIndex={0}
      className={`${size === 'sm' ? 'max-h-72' : 'max-h-[65vh]'} overflow-y-auto overscroll-contain border border-bone/10 focus:outline-none focus-visible:border-brass/50 ${className}`}
    >
      {children}
    </div>
  )
})

/**
 * Pie de una lista paginada: carga la tanda siguiente sola cuando se llega al final del
 * contenedor (`root`), y deja el botón por si el navegador no avisa o se prefiere a mano.
 */
export function LoadMore({ hasMore, loading, onLoad, root, total, shown }: { hasMore: boolean; loading: boolean; onLoad: () => void; root?: HTMLElement | null; total: number; shown: number }) {
  const sentinel = useRef<HTMLDivElement>(null)
  const onLoadRef = useRef(onLoad)
  onLoadRef.current = onLoad

  useEffect(() => {
    if (!hasMore || loading || !sentinel.current || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) onLoadRef.current()
    }, { root: root ?? null, rootMargin: '0px 0px 200px 0px' })
    observer.observe(sentinel.current)
    return () => observer.disconnect()
  }, [hasMore, loading, root])

  return (
    <div ref={sentinel} className="flex flex-wrap items-center justify-between gap-3 border-t border-bone/10 px-4 py-3">
      <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-bone/35">
        {shown} de {total}
      </span>
      {hasMore ? (
        <button type="button" onClick={onLoad} disabled={loading} className="inline-flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.14em] text-bone/60 hover:text-brass disabled:opacity-50">
          <ArrowPathIcon className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Cargando…' : 'Cargar más'}
        </button>
      ) : (
        shown > 0 && <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-bone/25">No hay más</span>
      )}
    </div>
  )
}

type Page = { data: unknown[]; meta: { current_page: number; last_page: number; total: number } }

/**
 * Lista paginada que se va completando ("cargar más"). `fetchPage` se vuelve a pedir desde la
 * primera página cada vez que cambia (por eso conviene envolverla en useCallback con sus filtros).
 * Si el filtro cambia mientras llega una página vieja, esa respuesta se descarta.
 */
export function usePagedList<R extends Page>(fetchPage: (page: number) => Promise<R>, onError: (cause: unknown) => void) {
  type T = R['data'][number]
  const [items, setItems] = useState<T[]>([])
  const [meta, setMeta] = useState({ page: 0, last: 1, total: 0 })
  const [last, setLast] = useState<R | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const generation = useRef(0)
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError

  const reload = useCallback(async () => {
    const gen = ++generation.current
    setLoading(true)
    try {
      const result = await fetchPage(1)
      if (gen !== generation.current) return
      setItems(result.data as T[])
      setMeta({ page: result.meta.current_page, last: result.meta.last_page, total: result.meta.total })
      setLast(result)
    } catch (cause) {
      if (gen === generation.current) onErrorRef.current(cause)
    } finally {
      if (gen === generation.current) setLoading(false)
    }
  }, [fetchPage])

  useEffect(() => {
    void reload()
  }, [reload])

  const loadMore = useCallback(async () => {
    if (loadingMore || loading || meta.page >= meta.last) return
    const gen = generation.current
    setLoadingMore(true)
    try {
      const result = await fetchPage(meta.page + 1)
      if (gen !== generation.current) return
      // Si entre tanda y tanda entró un registro nuevo, el primero de la página siguiente
      // puede repetirse: se descartan los que ya están.
      setItems((current) => {
        const seen = new Set(current.map((x) => JSON.stringify((x as { id?: unknown }).id ?? x)))
        return [...current, ...(result.data as T[]).filter((x) => !seen.has(JSON.stringify((x as { id?: unknown }).id ?? x)))]
      })
      setMeta({ page: result.meta.current_page, last: result.meta.last_page, total: result.meta.total })
      setLast(result)
    } catch (cause) {
      if (gen === generation.current) onErrorRef.current(cause)
    } finally {
      if (gen === generation.current) setLoadingMore(false)
    }
  }, [fetchPage, loading, loadingMore, meta.last, meta.page])

  return { items, setItems, total: meta.total, hasMore: meta.page < meta.last, loading, loadingMore, loadMore, reload, last, setTotal: (fn: (n: number) => number) => setMeta((m) => ({ ...m, total: fn(m.total) })) }
}

/**
 * Ventana de detalle o edición. En celular ocupa toda la pantalla; en desktop va centrada. El
 * contenido tiene su propio scroll y la página de atrás no se mueve. Se cierra con Esc, con la X
 * o tocando afuera.
 */
export function Modal({ title, subtitle, onClose, children, footer }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const titleId = useId()

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panel.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('keydown', onKey)
      previous?.focus?.()
    }
  }, [])

  // Va directo al <body>: si algún contenedor de la página tiene transform (animaciones de
  // entrada), un `fixed` adentro dejaría de cubrir toda la pantalla.
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-stretch justify-center bg-black/70 sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="flex w-full flex-col bg-ink text-bone shadow-2xl focus:outline-none sm:max-h-[85vh] sm:max-w-xl sm:border sm:border-bone/20"
      >
        <div className="flex items-start justify-between gap-4 border-b border-bone/15 p-5">
          <div className="min-w-0">
            {subtitle && <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">{subtitle}</p>}
            <h3 id={titleId} className="mt-1 font-display text-xl font-extrabold tracking-tight">{title}</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="-m-2 p-2 text-bone/50 hover:text-bone">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">{children}</div>
        {footer && <div className="border-t border-bone/15 p-4">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

/**
 * Botones flotantes de "ir arriba" e "ir abajo". Solo aparecen cuando la página mide más de dos
 * pantallas, y cada uno se esconde cuando ya se está en ese extremo.
 */
export function ScrollEdgeButtons() {
  const [state, setState] = useState({ long: false, top: true, bottom: false })

  useEffect(() => {
    const update = () => {
      const el = document.documentElement
      const long = el.scrollHeight > window.innerHeight * 2
      const top = window.scrollY < 300
      const bottom = window.scrollY + window.innerHeight >= el.scrollHeight - 300
      setState((s) => (s.long === long && s.top === top && s.bottom === bottom ? s : { long, top, bottom }))
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    // El alto cambia sin scroll (pestañas, listas que cargan): se revisa también cuando cambia el contenido.
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    observer?.observe(document.body)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      observer?.disconnect()
    }
  }, [])

  if (!state.long) return null
  const button = 'flex h-10 w-10 items-center justify-center border border-bone/25 bg-ink/90 text-bone/70 shadow-lg backdrop-blur transition-colors hover:border-brass hover:text-brass'

  return (
    // Más arriba que las barras de "Guardar" pegadas al pie (bottom-4 y ~70 px de alto).
    <div className="fixed bottom-28 right-4 z-30 flex flex-col gap-2 sm:right-6">
      {!state.top && (
        <button type="button" aria-label="Ir arriba" title="Ir arriba" className={button} onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
          <ArrowUpIcon className="h-4 w-4" />
        </button>
      )}
      {!state.bottom && (
        <button
          type="button"
          aria-label="Ir abajo"
          title="Ir abajo"
          className={button}
          onClick={() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' })}
        >
          <ArrowDownIcon className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Contenido / Legales / Avisos                                        */
/* ------------------------------------------------------------------ */

export function formatLongDateSafe(date: string) {
  try {
    return formatLongDate(date)
  } catch {
    return date
  }
}

/* ------------------------------------------------------------------ */
/* Citas (admin)                                                       */
/* ------------------------------------------------------------------ */
