import { useEffect, useRef, useState } from 'react'
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline'
import { todayISO } from '../lib/format'

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const WEEKDAYS = ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá']
const PAGE = 12

type View = 'years' | 'months' | 'days'

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`
const parts = (value?: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '')
  return m ? { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) } : null
}

/**
 * Calendario propio (en vez del del navegador). Para fechas lejanas, como un cumpleaños,
 * conviene abrir en "years": se elige año → mes → día sin pasar mes por mes.
 */
export function CalendarPicker({
  value,
  onSelect,
  onClose,
  min,
  max,
  startView = 'days',
  initialYear,
}: {
  value: string
  onSelect: (value: string) => void
  onClose: () => void
  min?: string
  max?: string
  startView?: View
  /** Año que se muestra al abrir si todavía no hay fecha. */
  initialYear?: number
}) {
  const today = todayISO()
  const selected = parts(value)
  const fallback = parts(today)!
  const [view, setView] = useState<View>(selected ? 'days' : startView)
  const [cursor, setCursor] = useState(() => ({
    year: selected?.year ?? initialYear ?? fallback.year,
    month: selected?.month ?? (initialYear ? 0 : fallback.month),
  }))
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    panel.current?.focus()
  }, [])

  const minYear = parts(min)?.year ?? -Infinity
  const maxYear = parts(max)?.year ?? Infinity
  const monthOutOfRange = (year: number, month: number) =>
    (min !== undefined && iso(year, month, 31) < min.slice(0, 10)) || (max !== undefined && iso(year, month, 1) > max.slice(0, 10))
  const dayOutOfRange = (date: string) =>
    (min !== undefined && date < min.slice(0, 10)) || (max !== undefined && date > max.slice(0, 10))

  const step = (direction: -1 | 1) => {
    if (view === 'years') setCursor((c) => ({ ...c, year: c.year + direction * PAGE }))
    else if (view === 'months') setCursor((c) => ({ ...c, year: c.year + direction }))
    else
      setCursor((c) => {
        const month = c.month + direction
        return { year: c.year + Math.floor(month / 12), month: (month + 12) % 12 }
      })
  }

  const pageStart = Math.floor(cursor.year / PAGE) * PAGE
  const prev = cursor.month === 0 ? { year: cursor.year - 1, month: 11 } : { year: cursor.year, month: cursor.month - 1 }
  const next = cursor.month === 11 ? { year: cursor.year + 1, month: 0 } : { year: cursor.year, month: cursor.month + 1 }
  const canGoBack =
    view === 'years' ? pageStart > minYear : view === 'months' ? cursor.year > minYear : !monthOutOfRange(prev.year, prev.month)
  const canGoForward =
    view === 'years'
      ? pageStart + PAGE - 1 < maxYear
      : view === 'months'
        ? cursor.year < maxYear
        : !monthOutOfRange(next.year, next.month)

  const title =
    view === 'years' ? `${pageStart} – ${pageStart + PAGE - 1}` : view === 'months' ? String(cursor.year) : `${MONTHS[cursor.month]} ${cursor.year}`

  const firstWeekday = new Date(cursor.year, cursor.month, 1).getDay()
  const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate()

  const cell = 'flex items-center justify-center font-mono text-[12px] transition-colors disabled:cursor-not-allowed disabled:opacity-25'

  return (
    <div
      ref={panel}
      role="dialog"
      aria-label="Elegir fecha"
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          onClose()
        }
      }}
      className="w-[300px] border border-ink/15 bg-paper p-4 text-ink shadow-[0_18px_40px_-12px_rgba(0,0,0,0.35)] outline-none"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => step(-1)}
          disabled={!canGoBack}
          aria-label="Anterior"
          className="flex h-8 w-8 items-center justify-center text-ink/60 transition-colors hover:bg-ink/5 hover:text-ink disabled:opacity-25"
        >
          <ChevronLeftIcon className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setView(view === 'days' ? 'months' : 'years')}
          disabled={view === 'years'}
          aria-label={view === 'years' ? title : `${title}: cambiar ${view === 'days' ? 'mes' : 'año'}`}
          className="flex-1 py-1.5 font-mono text-[11px] uppercase tracking-[0.16em] transition-colors hover:text-brass disabled:hover:text-ink"
        >
          {title}
        </button>
        <button
          type="button"
          onClick={() => step(1)}
          disabled={!canGoForward}
          aria-label="Siguiente"
          className="flex h-8 w-8 items-center justify-center text-ink/60 transition-colors hover:bg-ink/5 hover:text-ink disabled:opacity-25"
        >
          <ChevronRightIcon className="h-4 w-4" />
        </button>
      </div>

      {view === 'years' && (
        <div className="grid grid-cols-3 gap-1">
          {Array.from({ length: PAGE }, (_, index) => pageStart + index).map((year) => (
            <button
              key={year}
              type="button"
              disabled={year < minYear || year > maxYear}
              onClick={() => {
                setCursor((c) => ({ ...c, year }))
                setView('months')
              }}
              className={`${cell} h-11 ${year === selected?.year ? 'bg-ink text-bone' : 'hover:bg-ink/5'}`}
            >
              {year}
            </button>
          ))}
        </div>
      )}

      {view === 'months' && (
        <div className="grid grid-cols-3 gap-1">
          {MONTHS.map((name, month) => (
            <button
              key={name}
              type="button"
              disabled={monthOutOfRange(cursor.year, month)}
              onClick={() => {
                setCursor((c) => ({ ...c, month }))
                setView('days')
              }}
              className={`${cell} h-11 ${
                selected?.year === cursor.year && selected.month === month ? 'bg-ink text-bone' : 'hover:bg-ink/5'
              }`}
            >
              {name.slice(0, 3)}
            </button>
          ))}
        </div>
      )}

      {view === 'days' && (
        <>
          <div className="mb-1 grid grid-cols-7">
            {WEEKDAYS.map((day) => (
              <span key={day} className="py-1 text-center font-mono text-[10px] uppercase tracking-[0.1em] text-ink/40">
                {day}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-y-1">
            {Array.from({ length: firstWeekday }, (_, index) => (
              <span key={`blank-${index}`} />
            ))}
            {Array.from({ length: daysInMonth }, (_, index) => index + 1).map((day) => {
              const date = iso(cursor.year, cursor.month, day)
              const isSelected = date === value
              return (
                <button
                  key={date}
                  type="button"
                  disabled={dayOutOfRange(date)}
                  onClick={() => onSelect(date)}
                  aria-label={`${day} de ${MONTHS[cursor.month].toLowerCase()} de ${cursor.year}`}
                  aria-pressed={isSelected}
                  className={`${cell} mx-auto h-9 w-9 ${
                    isSelected
                      ? 'bg-ink text-bone'
                      : date === today
                        ? 'ring-1 ring-inset ring-brass hover:bg-ink/5'
                        : 'hover:bg-ink/5'
                  }`}
                >
                  {day}
                </button>
              )
            })}
          </div>
        </>
      )}

      {view !== 'days' && (
        <p className="mt-3 text-center text-[11px] text-ink/45">
          {view === 'years' ? 'Elegí el año' : 'Elegí el mes'}
        </p>
      )}
    </div>
  )
}
