import type { ReactNode } from 'react'

type Props = {
  index: string
  label: string
  title: ReactNode
  script?: string
  description?: string
  light?: boolean
  align?: 'left' | 'center'
  action?: ReactNode
}

export function SectionHeading({
  index,
  label,
  title,
  script,
  description,
  light = false,
  align = 'left',
  action,
}: Props) {
  return (
    <div
      className={`flex flex-col gap-6 ${
        align === 'center' ? 'items-center text-center' : 'md:flex-row md:items-end md:justify-between'
      }`}
    >
      <div className={align === 'center' ? 'max-w-3xl' : 'max-w-4xl'}>
        <div className={`flex items-center gap-3 ${align === 'center' ? 'justify-center' : ''}`}>
          <span className={`font-mono text-[11px] ${light ? 'text-brass' : 'text-brass'}`}>{index}</span>
          <span className={`h-px w-8 ${light ? 'bg-bone/30' : 'bg-ink/25'}`} />
          <span className={`eyebrow ${light ? 'text-bone/50' : ''}`}>{label}</span>
        </div>

        <h2
          className={`mt-5 font-display text-headline font-extrabold ${
            light ? 'text-bone' : 'text-ink'
          }`}
        >
          {title}
          {script && (
            <>
              {' '}
              <span className="relative inline-block font-script text-[0.62em] font-normal tracking-normal text-brass">
                {script}
              </span>
            </>
          )}
        </h2>

        {description && (
          <p className={`mt-5 max-w-xl text-[15px] leading-relaxed ${light ? 'text-bone/60' : 'text-ink/60'}`}>
            {description}
          </p>
        )}
      </div>

      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}
