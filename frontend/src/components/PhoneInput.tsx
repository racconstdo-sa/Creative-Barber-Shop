import { PHONE_PREFIX, phoneLocalDigits, phoneLocalDisplay } from '../lib/phone'

/**
 * Teléfono con el +502 fijo: se ve siempre y no se puede borrar.
 * Se escriben solo los 8 dígitos; hacia afuera el valor es "+502 5555 0004" (o vacío).
 */
export function PhoneInput({
  value,
  onChange,
  required = false,
  className = 'field',
  placeholder = '5555 5555',
  id,
}: {
  value: string
  onChange: (value: string) => void
  required?: boolean
  className?: string
  placeholder?: string
  id?: string
}) {
  return (
    <div className="relative">
      {/* El +502 va por CSS (no como texto) para que no se sume al nombre de la etiqueta. */}
      <span
        aria-hidden="true"
        data-prefix={PHONE_PREFIX}
        className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 font-sans text-[15px] opacity-60 before:content-[attr(data-prefix)]"
      />
      <input
        id={id}
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        value={phoneLocalDisplay(value)}
        onChange={(event) => {
          const digits = phoneLocalDigits(event.target.value)
          onChange(digits ? `${PHONE_PREFIX} ${phoneLocalDisplay(digits)}` : '')
        }}
        required={required}
        placeholder={placeholder}
        pattern="\d{4} \d{4}"
        title="8 dígitos, por ejemplo 5555 5555"
        className={className}
        style={{ paddingLeft: '3.75rem' }}
      />
    </div>
  )
}
