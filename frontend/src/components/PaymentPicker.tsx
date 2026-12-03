import type { PaymentMethod } from '../types'

/** Cobro elegido al validar. Tarjeta y transferencia piden el N.º de comprobante. */
export type PaymentDraft = { method: PaymentMethod | ''; reference: string; gift: string; tip: string }

export const emptyPayment: PaymentDraft = { method: '', reference: '', gift: '', tip: '' }

const METHODS: [PaymentMethod, string][] = [
  ['cash', 'Efectivo'],
  ['card', 'Tarjeta'],
  ['transfer', 'Transferencia'],
  ['package', 'Paquete'],
  ['gift_card', 'Tarjeta regalo'],
]

export const needsReference = (method: PaymentDraft['method']) => method === 'card' || method === 'transfer'

/** Listo para validar: medio elegido y, si corresponde, el número o el código de la tarjeta de regalo. */
export function paymentReady(draft: PaymentDraft): boolean {
  if (!draft.method) return false
  if (needsReference(draft.method)) return draft.reference.trim() !== ''
  if (draft.method === 'gift_card') return draft.gift.trim() !== ''
  return true
}

export function tipCents(draft: PaymentDraft): number {
  return Math.max(0, Math.round((Number(draft.tip.replace(',', '.')) || 0) * 100))
}

/** Lo que se manda a la API. */
export function paymentPayload(draft: PaymentDraft) {
  return {
    payment_method: draft.method as PaymentMethod,
    payment_reference: needsReference(draft.method) ? draft.reference.trim() : undefined,
    gift_code: draft.method === 'gift_card' ? draft.gift.trim() : undefined,
    tip_cents: tipCents(draft),
  }
}

export function PaymentPicker({ value, onChange }: { value: PaymentDraft; onChange: (value: PaymentDraft) => void }) {
  const set = (patch: Partial<PaymentDraft>) => onChange({ ...value, ...patch })

  return (
    <fieldset className="mt-4">
      <legend className="mb-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Cobro *</legend>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {METHODS.map(([method, label]) => (
          <button
            key={method}
            type="button"
            aria-pressed={value.method === method}
            onClick={() => set({ method })}
            className={`border px-2 py-2 font-mono text-[9px] uppercase tracking-[0.12em] transition-colors ${
              value.method === method ? 'border-brass bg-brass text-ink' : 'border-bone/20 text-bone/60 hover:border-bone/50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {needsReference(value.method) && (
        <label className="mt-2 block">
          <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">
            {value.method === 'card' ? 'N.º de autorización *' : 'N.º de transferencia *'}
          </span>
          <input
            value={value.reference}
            onChange={(event) => set({ reference: event.target.value.toUpperCase() })}
            maxLength={60}
            autoFocus
            placeholder={value.method === 'card' ? 'Ej. 004512' : 'Ej. 123456789'}
            className="field-light font-mono"
          />
        </label>
      )}

      {value.method === 'gift_card' && (
        <label className="mt-2 block">
          <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Código de la tarjeta *</span>
          <input value={value.gift} onChange={(event) => set({ gift: event.target.value.toUpperCase() })} placeholder="CB-G-XXXXXX" className="field-light font-mono" />
        </label>
      )}

      {value.method && value.method !== 'package' && (
        <label className="mt-2 block">
          <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Propina (Q, opcional)</span>
          <input value={value.tip} onChange={(event) => set({ tip: event.target.value })} inputMode="decimal" placeholder="0" className="field-light" />
        </label>
      )}
    </fieldset>
  )
}
