/** Marca a un cliente con faltas recientes (turnos a los que no llegó). */
export function NoShowBadge({ count, className = '' }: { count?: number; className?: string }) {
  if (!count) return null

  return (
    <span
      title="Turnos recientes a los que no llegó (por cuenta o teléfono)"
      className={`ml-2 inline-block border border-red-400/50 bg-red-500/10 px-1.5 py-0.5 align-middle font-mono text-[9px] uppercase tracking-[0.1em] text-red-300 ${className}`}
    >
      {count} {count === 1 ? 'falta' : 'faltas'}
    </span>
  )
}
