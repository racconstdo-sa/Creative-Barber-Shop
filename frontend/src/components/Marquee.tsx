export function Marquee({ items }: { items: string[] }) {
  if (items.length === 0) return null

  const repeated = [...items, ...items, ...items, ...items]

  return (
    <div className="overflow-hidden border-y border-ink/10 bg-brass py-3 text-ink">
      <div className="flex w-max animate-marquee items-center gap-8 whitespace-nowrap">
        {repeated.map((item, index) => (
          <span
            key={`${item}-${index}`}
            className="flex items-center gap-8 font-mono text-[10px] uppercase tracking-[0.24em]"
          >
            {item}
            <span aria-hidden className="inline-block h-1 w-1 rounded-full bg-ink/60" />
          </span>
        ))}
      </div>
    </div>
  )
}
