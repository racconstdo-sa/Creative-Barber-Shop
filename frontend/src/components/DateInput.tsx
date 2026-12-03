import { CalendarDaysIcon } from '@heroicons/react/24/outline'
import { useEffect, useRef, useState } from 'react'

/** "2026-12-02" → "02/12/2026". */
export function isoToDmy(iso?: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '')
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ''
}

/** "02/12/2026" → "2026-12-02"; null si la fecha no existe. */
export function dmyToIso(dmy: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dmy)
  if (!m) return null
  const [, d, mo, y] = m
  const date = new Date(Number(y), Number(mo) - 1, Number(d))
  if (date.getFullYear() !== Number(y) || date.getMonth() !== Number(mo) - 1 || date.getDate() !== Number(d)) return null
  return `${y}-${mo}-${d}`
}

/** Pone las barras mientras se escribe: "0212" → "02/12". */
function mask(text: string): string {
  const digits = text.replace(/\D+/g, '').slice(0, 8)
  if (digits.length <= 2) return digits
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
}

/**
 * Fecha que se ve y se escribe como día/mes/año, sin importar el idioma del navegador.
 * Hacia afuera el valor sigue siendo "AAAA-MM-DD" (o vacío). El ícono abre el calendario del navegador.
 */
export function DateInput({
  value,
  onChange,
  required = false,
  className = 'field',
  min,
  max,
  id,
  ariaLabel,
  disabled = false,
}: {
  value: string
  onChange: (value: string) => void
  required?: boolean
  className?: string
  min?: string
  max?: string
  id?: string
  ariaLabel?: string
  disabled?: boolean
}) {
  const [text, setText] = useState(() => isoToDmy(value))
  const picker = useRef<HTMLInputElement>(null)

  // Si el valor cambia desde afuera (botones "Hoy", "Siguiente"...), se refleja aquí.
  useEffect(() => {
    if (dmyToIso(text) !== (value || null)) setText(isoToDmy(value))
  }, [value])

  const openPicker = () => {
    const input = picker.current
    if (!input) return
    try {
      input.showPicker()
    } catch {
      input.focus()
      input.click()
    }
  }

  return (
    <div className="relative">
      <input
        id={id}
        type="text"
        inputMode="numeric"
        aria-label={ariaLabel}
        placeholder="dd/mm/aaaa"
        value={text}
        onChange={(event) => {
          const next = mask(event.target.value)
          setText(next)
          if (next === '') onChange('')
          else {
            const iso = dmyToIso(next)
            if (iso) onChange(iso)
          }
        }}
        onBlur={() => {
          // Si quedó a medias o inválida, vuelve a la última fecha buena.
          if (text !== '' && !dmyToIso(text)) setText(isoToDmy(value))
        }}
        required={required}
        disabled={disabled}
        pattern="\d{2}/\d{2}/\d{4}"
        title="Fecha en formato día/mes/año, por ejemplo 02/12/2026"
        className={className}
        style={{ paddingRight: '2.75rem' }}
      />
      <button
        type="button"
        onClick={openPicker}
        disabled={disabled}
        aria-label="Abrir calendario"
        className="absolute inset-y-0 right-0 flex items-center px-3 opacity-60 hover:opacity-100"
      >
        <CalendarDaysIcon className="h-5 w-5" />
      </button>
      <input
        ref={picker}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        value={value}
        min={min}
        max={max}
        onChange={(event) => {
          onChange(event.target.value)
          setText(isoToDmy(event.target.value))
        }}
        className="pointer-events-none absolute bottom-0 right-0 h-px w-px opacity-0"
      />
    </div>
  )
}

/** Fecha (día/mes/año) + hora, con valor "AAAA-MM-DDTHH:MM" como un datetime-local. */
export function DateTimeInput({
  value,
  onChange,
  required = false,
  className = 'field',
}: {
  value: string
  onChange: (value: string) => void
  required?: boolean
  className?: string
}) {
  const [date, time] = (value || '').split('T')
  const [pendingTime, setPendingTime] = useState(time?.slice(0, 5) || '')
  useEffect(() => {
    if (time) setPendingTime(time.slice(0, 5))
  }, [time])

  return (
    <div className="grid grid-cols-[1fr_auto] gap-2">
      <DateInput
        value={date || ''}
        onChange={(d) => onChange(d ? `${d}T${pendingTime || '00:00'}` : '')}
        required={required}
        className={className}
      />
      <input
        type="time"
        value={pendingTime}
        onChange={(event) => {
          setPendingTime(event.target.value)
          if (date) onChange(`${date}T${event.target.value || '00:00'}`)
        }}
        className={className}
        aria-label="Hora"
      />
    </div>
  )
}
