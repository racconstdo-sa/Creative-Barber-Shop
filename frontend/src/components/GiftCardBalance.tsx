import { useState } from 'react'
import type { FormEvent } from 'react'
import { api, ApiError } from '../lib/api'
import { formatLongDate, formatMoney } from '../lib/format'
import type { GiftCardInfo } from '../types'

/** "¿Tenés una tarjeta de regalo?" — consulta de saldo con el código. */
export function GiftCardBalance() {
  const [code, setCode] = useState('')
  const [card, setCard] = useState<GiftCardInfo | null>(null)
  const [error, setError] = useState<string | null>(null)

  const check = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setCard(null)
    try {
      setCard((await api.giftCardBalance(code)).gift_card)
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 404 ? 'No encontramos esa tarjeta.' : 'No pudimos consultar el saldo.')
    }
  }

  return (
    <div className="border border-ink/15 bg-paper p-6">
      <p className="font-display text-base font-semibold">¿Tenés una tarjeta de regalo?</p>
      <form onSubmit={check} className="mt-3 flex flex-wrap gap-2">
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Código" aria-label="Código de la tarjeta" className="field max-w-[220px] font-mono" required />
        <button type="submit" className="btn-outline text-[10px]">Ver saldo</button>
      </form>
      {card && (
        <p className="mt-3 text-sm">
          {card.usable ? (
            <>Saldo: <strong>{formatMoney(card.balance_cents)}</strong>{card.expires_at ? ` · vence ${formatLongDate(card.expires_at)}` : ''}. Usala al pagar en el studio.</>
          ) : (
            'Esta tarjeta ya no tiene saldo o venció.'
          )}
        </p>
      )}
      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
    </div>
  )
}
