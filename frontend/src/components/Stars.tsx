import { StarIcon } from '@heroicons/react/24/solid'
import { StarIcon as StarOutline } from '@heroicons/react/24/outline'

/** Estrellas de 1 a 5 (solo lectura, o seleccionables si se pasa onChange). */
export function Stars({
  value,
  onChange,
  size = 'h-4 w-4',
  className = '',
}: {
  value: number
  onChange?: (value: number) => void
  size?: string
  className?: string
}) {
  const rounded = Math.round(value)
  return (
    <span className={`inline-flex items-center gap-0.5 ${className}`} aria-label={`${value} de 5`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const Icon = n <= rounded ? StarIcon : StarOutline
        return onChange ? (
          <button key={n} type="button" onClick={() => onChange(n)} aria-label={`${n} estrella${n > 1 ? 's' : ''}`} className="p-0.5">
            <Icon className={`${size} text-brass transition-transform hover:scale-110`} />
          </button>
        ) : (
          <Icon key={n} className={`${size} text-brass`} aria-hidden />
        )
      })}
    </span>
  )
}
