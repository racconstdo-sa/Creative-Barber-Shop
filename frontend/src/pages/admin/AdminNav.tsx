import { useEffect, useState } from 'react'
import type { ComponentType, SVGProps } from 'react'
import { ChevronDownIcon } from '@heroicons/react/24/outline'

export type NavItem<K extends string> = {
  key: K
  label: string
  hint: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
}

export type NavGroup<K extends string> = { label: string; items: NavItem<K>[] }

type Props<K extends string> = {
  groups: NavGroup<K>[]
  active: K
  onSelect: (key: K) => void
}

/**
 * Menú lateral de /admin agrupado por categorías. Cada categoría se despliega
 * como un acordeón (una abierta a la vez) para que la lista no sea eterna.
 * En pantallas chicas el menú entero se pliega detrás de un botón con la sección actual.
 */
export function AdminNav<K extends string>({ groups, active, onSelect }: Props<K>) {
  const activeGroup = groups.find((g) => g.items.some((i) => i.key === active))
  const current = activeGroup?.items.find((i) => i.key === active)

  const [open, setOpen] = useState<string | null>(activeGroup?.label ?? null)
  const [mobileOpen, setMobileOpen] = useState(false)

  // Si la sección cambia desde afuera (p. ej. el Resumen abre Tienda), se despliega su categoría.
  useEffect(() => {
    if (activeGroup) setOpen(activeGroup.label)
  }, [activeGroup?.label])

  const select = (key: K) => {
    onSelect(key)
    setMobileOpen(false)
  }

  const CurrentIcon = current?.icon

  return (
    <nav
      aria-label="Secciones de administración"
      className="no-scrollbar lg:sticky lg:top-28 lg:max-h-[calc(100vh-8rem)] lg:self-start lg:overflow-y-auto"
    >
      <button
        type="button"
        onClick={() => setMobileOpen((o) => !o)}
        aria-expanded={mobileOpen}
        className="flex w-full items-center justify-between gap-3 border border-bone/20 px-4 py-3 text-left lg:hidden"
      >
        <span className="flex items-center gap-3">
          {CurrentIcon && <CurrentIcon className="h-4 w-4 shrink-0 text-brass" />}
          <span>
            <span className="block font-mono text-[9px] uppercase tracking-[0.2em] text-bone/40">
              {activeGroup?.label ?? 'Secciones'}
            </span>
            <span className="mt-0.5 block font-mono text-[10px] uppercase tracking-[0.14em] text-bone">
              {current?.label ?? 'Elegí una sección'}
            </span>
          </span>
        </span>
        <ChevronDownIcon className={`h-4 w-4 shrink-0 text-bone/60 transition-transform duration-300 ${mobileOpen ? 'rotate-180' : ''}`} />
      </button>

      <div className={`${mobileOpen ? 'block' : 'hidden'} mt-3 border-t border-bone/10 lg:mt-0 lg:block`}>
        {groups.map((group) => {
          const isOpen = open === group.label
          const hasActive = group === activeGroup

          return (
            <div key={group.label} className="border-b border-bone/10">
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : group.label)}
                aria-expanded={isOpen}
                className="group flex w-full items-center justify-between gap-3 py-3.5 text-left"
              >
                <span
                  className={`font-mono text-[10px] uppercase tracking-[0.2em] transition-colors ${
                    hasActive ? 'text-brass' : 'text-bone/70 group-hover:text-bone'
                  }`}
                >
                  {group.label}
                </span>
                <span className="flex items-center gap-2 text-bone/35">
                  <span className="font-mono text-[10px]">{group.items.length}</span>
                  <ChevronDownIcon className={`h-4 w-4 transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`} />
                </span>
              </button>

              {isOpen && (
                <ul className="space-y-1 pb-3">
                  {group.items.map((item) => {
                    const Icon = item.icon
                    const isActive = item.key === active

                    return (
                      <li key={item.key}>
                        <button
                          type="button"
                          onClick={() => select(item.key)}
                          aria-current={isActive ? 'page' : undefined}
                          className={`flex w-full items-center gap-3 border px-4 py-2.5 text-left transition-colors ${
                            isActive
                              ? 'border-brass bg-brass text-ink'
                              : 'border-transparent text-bone/60 hover:border-bone/20 hover:text-bone'
                          }`}
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="min-w-0">
                            <span className="block font-mono text-[10px] uppercase tracking-[0.14em]">{item.label}</span>
                            <span className={`mt-0.5 block text-[11px] ${isActive ? 'text-ink/60' : 'text-bone/35'}`}>
                              {item.hint}
                            </span>
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )
        })}
      </div>
    </nav>
  )
}
