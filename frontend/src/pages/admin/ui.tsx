// Componentes y utilidades compartidos por las pestañas del admin.
import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowPathIcon, CheckIcon, PhotoIcon } from '@heroicons/react/24/outline'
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
        <DateInput value={value} onChange={onChange} required={required} className="field-light" />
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
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  const { toast } = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)

  const upload = async (file: File | undefined) => {
    if (!file) return
    setUploading(true)
    try {
      const result = await api.admin.upload(file)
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
