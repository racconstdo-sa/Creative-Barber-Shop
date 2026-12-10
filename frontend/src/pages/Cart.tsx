import { useEffect, useState } from 'react'
import { PhoneInput } from '../components/PhoneInput'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRightIcon, TrashIcon } from '@heroicons/react/24/outline'
import { useCart } from '../context/CartContext'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { api, ApiError } from '../lib/api'
import { formatMoney } from '../lib/format'
import { SitePageHero } from '../components/PageHero'
import { Reveal } from '../components/Reveal'
import { useSettings } from '../context/SettingsContext'

const emptyForm = { customer_name: '', customer_phone: '', customer_email: '', notes: '' }

export function Cart() {
  const { lines, totalCents, setQuantity, remove, clear, count } = useCart()
  const { user } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()
  const { site } = useSettings()

  const [form, setForm] = useState({
    ...emptyForm,
    customer_name: user?.name ?? '',
    customer_phone: user?.phone ?? '',
    customer_email: user?.email ?? '',
  })
  // La sesión llega después del primer render (al recargar o entrar directo a /carrito):
  // completa los datos vacíos sin pisar lo que el cliente ya escribió.
  useEffect(() => {
    if (!user) return
    setForm((current) => ({
      ...current,
      customer_name: current.customer_name || user.name || '',
      customer_phone: current.customer_phone || user.phone || '',
      customer_email: current.customer_email || user.email || '',
    }))
  }, [user])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [couponCode, setCouponCode] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; name: string } | null>(null)
  const [discountCents, setDiscountCents] = useState(0)
  const [couponMsg, setCouponMsg] = useState<string | null>(null)

  const finalTotal = Math.max(0, totalCents - discountCents)

  const applyCoupon = async () => {
    if (!couponCode.trim()) return
    setCouponMsg(null)
    try {
      const res = await api.validateCoupon({ code: couponCode.trim(), subtotal_cents: totalCents })
      setAppliedCoupon(res.coupon ? { code: res.coupon.code, name: res.coupon.name } : { code: couponCode.trim().toUpperCase(), name: 'Cupón' })
      setDiscountCents(res.discount_cents)
      setCouponMsg(`Cupón aplicado: -${formatMoney(res.discount_cents)}`)
    } catch (cause) {
      setAppliedCoupon(null)
      setDiscountCents(0)
      setCouponMsg(cause instanceof ApiError ? cause.firstError() : 'No pudimos validar el cupón.')
    }
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!lines.length) return

    setSubmitting(true)
    setError(null)

    try {
      const data = await api.createOrder({
        ...form,
        coupon_code: appliedCoupon?.code || undefined,
        items: lines.map((line) => ({ product_id: line.product.id, quantity: line.quantity })),
      })
      clear()
      toast('Pedido recibido. Te avisamos cuando esté listo.')
      navigate(`/pedido/${data.order.code}`, { replace: true })
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos enviar el pedido.'
      setError(message)
      toast(message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <SitePageHero page="cart" />

      <section className="bg-bone py-14 sm:py-20">
        <div className="container-x">
          {count === 0 ? (
            <div className="border border-ink/15 bg-paper p-8 text-center sm:p-14">
              <p className="font-display text-2xl font-extrabold tracking-tight">Tu carrito está vacío.</p>
              {site.shopOpen ? (
                <>
                  <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink/55">
                    Hay pomadas, gorras y camisetas esperando. Todo se prueba en el studio antes de llevártelo.
                  </p>
                  <Link to="/tienda" className="btn-solid mt-7">
                    Ir a la tienda
                    <ArrowRightIcon className="h-3.5 w-3.5" />
                  </Link>
                </>
              ) : (
                <>
                  <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink/55">
                    Por ahora no tenemos productos a la venta en línea. Mientras tanto, reservá tu corte.
                  </p>
                  <Link to="/reservar" className="btn-solid mt-7">
                    Reservar cita
                    <ArrowRightIcon className="h-3.5 w-3.5" />
                  </Link>
                </>
              )}
            </div>
          ) : (
            <div className="grid gap-10 lg:grid-cols-[1fr_380px]">
              <div>
                <div className="hidden border-b border-ink/15 pb-3 font-mono text-[9px] uppercase tracking-[0.18em] text-ink/40 sm:grid sm:grid-cols-[1fr_auto_auto_auto] sm:gap-6">
                  <span>Producto</span>
                  <span>Cantidad</span>
                  <span className="w-20 text-right">Precio</span>
                  <span className="w-6" />
                </div>

                {lines.map((line, index) => (
                  <Reveal key={line.product.id} delay={index * 40}>
                    <div className="grid grid-cols-[80px_1fr] gap-4 border-b border-ink/10 py-5 sm:grid-cols-[1fr_auto_auto_auto] sm:items-center sm:gap-6">
                      <div className="flex gap-4 sm:items-center">
                        <img
                          src={line.product.image_url}
                          alt={line.product.name}
                          className="h-20 w-20 shrink-0 object-cover"
                        />
                        <div>
                          <p className="font-display text-base font-semibold leading-tight">
                            {line.product.name}
                          </p>
                          <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.14em] text-ink/40 sm:hidden">
                            {formatMoney(line.product.price_cents)} c/u
                          </p>
                        </div>
                      </div>

                      <div className="col-start-2 flex items-center gap-2 sm:col-auto">
                        <div className="flex items-center border border-ink/20">
                          <button
                            type="button"
                            onClick={() => setQuantity(line.product.id, line.quantity - 1)}
                            className="h-9 w-9 font-mono text-sm transition-colors hover:bg-ink hover:text-bone"
                            aria-label="Quitar uno"
                          >
                            −
                          </button>
                          <span className="w-9 text-center font-mono text-[12px]">{line.quantity}</span>
                          <button
                            type="button"
                            onClick={() => setQuantity(line.product.id, line.quantity + 1)}
                            disabled={line.quantity >= line.product.stock}
                            className="h-9 w-9 font-mono text-sm transition-colors hover:bg-ink hover:text-bone disabled:opacity-30"
                            aria-label="Agregar uno"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      <p className="hidden w-20 text-right font-mono text-[12px] sm:block">
                        {formatMoney(line.product.price_cents * line.quantity)}
                      </p>

                      <button
                        type="button"
                        onClick={() => remove(line.product.id)}
                        className="hidden h-9 w-9 items-center justify-center text-ink/40 transition-colors hover:text-red-700 sm:flex"
                        aria-label="Quitar producto"
                      >
                        <TrashIcon className="h-4 w-4" />
                      </button>
                    </div>
                  </Reveal>
                ))}

                <div className="mt-6 flex items-center justify-between">
                  <Link to="/tienda" className="link-underline font-mono text-[10px] uppercase tracking-[0.16em]">
                    ← Seguir comprando
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      clear()
                      toast('Carrito vaciado', 'info')
                    }}
                    className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink/40 hover:text-ink"
                  >
                    Vaciar carrito
                  </button>
                </div>
              </div>

              <aside className="h-fit border border-ink/15 bg-paper p-6">
                <h2 className="font-display text-xl font-extrabold tracking-tight">Resumen</h2>

                <dl className="mt-5 space-y-3 border-b border-ink/10 pb-5 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-ink/55">Productos ({count})</dt>
                    <dd className="font-mono text-[12px]">{formatMoney(totalCents)}</dd>
                  </div>
                  {discountCents > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <dt>Descuento {appliedCoupon?.code ? `(${appliedCoupon.code})` : ''}</dt>
                      <dd className="font-mono text-[12px]">-{formatMoney(discountCents)}</dd>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <dt className="text-ink/55">Retiro en studio</dt>
                    <dd className="font-mono text-[12px] text-brass">Gratis</dd>
                  </div>
                </dl>

                <div className="mb-4">
                  <label className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-ink/45">Cupón</label>
                  <div className="flex gap-2">
                    <input value={couponCode} onChange={(e) => setCouponCode(e.target.value.toUpperCase())} placeholder="CÓDIGO" className="field" />
                    <button type="button" onClick={() => void applyCoupon()} className="btn-outline px-3 text-[10px]">Aplicar</button>
                  </div>
                  {couponMsg && <p className={`mt-1 text-[11px] ${appliedCoupon ? 'text-emerald-700' : 'text-red-600'}`}>{couponMsg}</p>}
                </div>

                <div className="flex items-baseline justify-between py-4">
                  <span className="font-mono text-[10px] uppercase tracking-[0.16em]">Total</span>
                  <span className="font-display text-2xl font-extrabold">{formatMoney(finalTotal)}</span>
                </div>

                <form onSubmit={handleSubmit} className="space-y-3">
                  {!site.shopEnabled && (
                    <p className="border border-red-900/20 bg-red-50 p-3 text-xs leading-relaxed text-red-800">
                      La tienda no está recibiendo pedidos por ahora. Podés guardar tu carrito y volver más tarde.
                    </p>
                  )}
                  <p className="eyebrow">Tus datos</p>
                  <label className="block">
                    <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-ink/45">
                      Nombre completo
                    </span>
                    <input
                      required
                      value={form.customer_name}
                      onChange={(event) => setForm({ ...form, customer_name: event.target.value })}
                      placeholder="Nombre completo"
                      className="field"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-ink/45">
                      Teléfono / WhatsApp
                    </span>
                    <PhoneInput
                      required
                      value={form.customer_phone}
                      onChange={(value) => setForm({ ...form, customer_phone: value })}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-ink/45">
                      Correo (opcional)
                    </span>
                    <input
                      type="email"
                      value={form.customer_email}
                      onChange={(event) => setForm({ ...form, customer_email: event.target.value })}
                      placeholder="Correo (opcional)"
                      className="field"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-ink/45">
                      Nota para el studio (opcional)
                    </span>
                    <textarea
                      rows={2}
                      value={form.notes}
                      onChange={(event) => setForm({ ...form, notes: event.target.value })}
                      placeholder="Nota para el studio (opcional)"
                      className="field resize-none"
                    />
                  </label>

                  {error && <p className="text-sm text-red-700">{error}</p>}

                  <button type="submit" disabled={submitting || !site.shopEnabled} className="btn-solid w-full disabled:opacity-50">
                    {submitting ? 'Enviando…' : 'Confirmar pedido'}
                    <ArrowRightIcon className="h-3.5 w-3.5" />
                  </button>

                  <p className="text-center text-[11px] leading-relaxed text-ink/40">
                    Pagás al retirar. Te escribimos por WhatsApp cuando esté listo.
                  </p>
                </form>
              </aside>
            </div>
          )}
        </div>
      </section>
    </>
  )
}
