import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { api, ApiError } from '../../lib/api'
import type { AdminSearchGroup, AdminSearchItem, AdminSearchType } from '../../types'

/** Lo que el Admin le pasa a la pestaña de destino para abrir el resultado elegido. */
export type SearchFocus = {
  type: AdminSearchType
  id?: number
  code?: string
  /** Texto para filtrar la lista de la pestaña ("Ver todos"). */
  q?: string
  /** Cambia en cada selección, para poder abrir dos veces el mismo resultado. */
  key: number
}

const MIN_CHARS = 2
const DEBOUNCE_MS = 250

const badgeLabels: Record<string, string> = {
  pending: 'Pendiente',
  confirmed: 'Confirmada',
  completed: 'Completada',
  cancelled: 'Cancelado',
  no_show: 'No vino',
  ready: 'Listo',
  delivered: 'Entregado',
  archived: 'Archivado',
  hidden: 'Oculto',
  admin: 'Admin',
  receptionist: 'Recepción',
  barber: 'Barbero',
  client: 'Cliente',
}

type Option = { group: AdminSearchGroup; item: AdminSearchItem | null }

export function AdminSearch({ onSelect }: { onSelect: (group: AdminSearchGroup, item: AdminSearchItem | null, query: string) => void }) {
  const [q, setQ] = useState('')
  const [groups, setGroups] = useState<AdminSearchGroup[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const listId = useId()

  const term = q.trim()
  const ready = term.length >= MIN_CHARS

  // Búsqueda con espera mientras se escribe; cancela la anterior si llega una nueva.
  useEffect(() => {
    if (!ready) {
      setGroups([])
      setError(null)
      setLoading(false)
      return
    }
    const controller = new AbortController()
    setLoading(true)
    const timer = window.setTimeout(() => {
      api.admin
        .search(term, controller.signal)
        .then((res) => {
          setGroups(res.groups)
          setError(null)
          setActive(0)
        })
        .catch((cause) => {
          if (controller.signal.aborted) return
          setGroups([])
          setError(cause instanceof ApiError ? cause.firstError() : 'No pudimos buscar.')
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false)
        })
    }, DEBOUNCE_MS)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [term, ready])

  // Ctrl/⌘ + K enfoca el buscador desde cualquier pestaña.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Clic afuera: se cierra la lista (el texto queda).
  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  // Lista plana para moverse con el teclado: resultados y, si hay más, "Ver todos".
  const options = useMemo<Option[]>(
    () => groups.flatMap((group) => [
      ...group.items.map((item) => ({ group, item })),
      ...(group.has_more ? [{ group, item: null }] : []),
    ]),
    [groups],
  )

  const choose = (option: Option) => {
    onSelect(option.group, option.item, term)
    setOpen(false)
    inputRef.current?.blur()
  }

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      if (open && q) setOpen(false)
      else setQ('')
      return
    }
    if (!options.length) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setOpen(true)
      setActive((i) => (i + 1) % options.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((i) => (i - 1 + options.length) % options.length)
    } else if (event.key === 'Enter' && open) {
      event.preventDefault()
      const option = options[active]
      if (option) choose(option)
    }
  }

  const showPanel = open && ready
  const optionId = (index: number) => `${listId}-opt-${index}`
  let index = -1

  return (
    <div ref={boxRef} className="relative w-full max-w-xl">
      <label className="flex items-center gap-3 border border-bone/20 bg-white/[0.03] px-3 py-2.5 transition-colors focus-within:border-brass">
        <MagnifyingGlassIcon className="h-4 w-4 shrink-0 text-bone/40" aria-hidden />
        <span className="sr-only">Buscar en la administración</span>
        <input
          ref={inputRef}
          type="search"
          value={q}
          onChange={(event) => {
            setQ(event.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="Buscar clientes, citas, pedidos, productos, servicios, usuarios…"
          className="min-w-0 flex-1 bg-transparent text-sm text-bone placeholder:text-bone/30 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showPanel && options.length ? optionId(active) : undefined}
          autoComplete="off"
          spellCheck={false}
        />
        {q ? (
          <button
            type="button"
            onClick={() => {
              setQ('')
              inputRef.current?.focus()
            }}
            className="text-bone/40 hover:text-bone"
            aria-label="Borrar búsqueda"
          >
            <XMarkIcon className="h-4 w-4" />
          </button>
        ) : (
          <kbd className="hidden shrink-0 border border-bone/15 px-1.5 py-0.5 font-mono text-[9px] text-bone/35 sm:block">Ctrl K</kbd>
        )}
      </label>

      {showPanel && (
        <div className="absolute inset-x-0 top-full z-40 mt-2 max-h-[70vh] overflow-y-auto border border-bone/15 bg-ink shadow-2xl">
          {loading && !groups.length ? (
            <p className="px-4 py-5 font-mono text-[10px] uppercase tracking-[0.16em] text-bone/40">Buscando…</p>
          ) : error ? (
            <p className="px-4 py-5 text-sm text-red-300">{error}</p>
          ) : !groups.length ? (
            <p className="px-4 py-5 text-sm text-bone/50">
              Sin coincidencias para <strong className="text-bone/80">«{term}»</strong>.
            </p>
          ) : (
            <ul id={listId} role="listbox" aria-label="Resultados de búsqueda" className={loading ? 'opacity-60' : ''}>
              {groups.map((group) => (
                <li key={group.type} role="presentation">
                  <p className="border-b border-bone/10 bg-white/[0.03] px-4 py-2 font-mono text-[9px] uppercase tracking-[0.18em] text-brass" aria-hidden>
                    {group.label}
                  </p>
                  <ul role="group" aria-label={group.label}>
                    {group.items.map((item) => {
                      index += 1
                      const i = index
                      return (
                        <li
                          key={item.id}
                          id={optionId(i)}
                          role="option"
                          aria-selected={i === active}
                          onMouseEnter={() => setActive(i)}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => choose({ group, item })}
                          className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-2.5 ${i === active ? 'bg-brass/15' : ''}`}
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm text-bone">{item.title}</span>
                            {item.subtitle && <span className="block truncate font-mono text-[10px] tracking-wide text-bone/40">{item.subtitle}</span>}
                          </span>
                          {item.badge && (
                            <span className="shrink-0 border border-bone/15 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/55">
                              {badgeLabels[item.badge] ?? item.badge}
                            </span>
                          )}
                        </li>
                      )
                    })}
                    {group.has_more && (() => {
                      index += 1
                      const i = index
                      return (
                        <li
                          id={optionId(i)}
                          role="option"
                          aria-selected={i === active}
                          onMouseEnter={() => setActive(i)}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => choose({ group, item: null })}
                          className={`cursor-pointer px-4 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-bone/50 ${i === active ? 'bg-brass/15 text-bone' : ''}`}
                        >
                          Ver todos en {group.label} →
                        </li>
                      )
                    })()}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
