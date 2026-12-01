import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRightIcon } from '@heroicons/react/24/outline'
import { api, ApiError } from '../lib/api'
import { useToast } from '../context/ToastContext'
import { PageHero } from '../components/PageHero'

export function ResetPassword() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const email = params.get('email') ?? ''
  const { toast } = useToast()

  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const linkIsValid = token !== '' && email !== ''

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)

    if (password !== confirmation) {
      setError('Las contraseñas no coinciden.')
      return
    }

    setSubmitting(true)
    try {
      const res = await api.resetPassword({ token, email, password, password_confirmation: confirmation })
      setDone(true)
      toast(res.message)
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos cambiar la contraseña.'
      setError(message)
      toast(message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <PageHero
        eyebrow="Mi cuenta"
        title="Contraseña"
        script="nueva"
        description="Elegí una contraseña nueva para tu cuenta. Al guardarla se cierran las sesiones abiertas."
      />
      <section className="bg-bone py-14 sm:py-20">
        <div className="container-x max-w-md">
          <div className="border border-ink/15 bg-paper p-6 sm:p-8">
            {!linkIsValid ? (
              <div className="space-y-4">
                <p className="text-sm leading-relaxed text-ink/70">
                  Este enlace está incompleto. Pedí uno nuevo desde <strong>Mi cuenta → ¿Olvidaste tu contraseña?</strong>
                </p>
                <Link to="/cuenta" className="btn-solid w-full">
                  Ir a Mi cuenta
                  <ArrowRightIcon className="h-3.5 w-3.5" />
                </Link>
              </div>
            ) : done ? (
              <div className="space-y-4">
                <p className="text-sm leading-relaxed text-ink/70">
                  Listo, tu contraseña cambió. Ya podés entrar con la nueva.
                </p>
                <Link to="/cuenta" className="btn-solid w-full">
                  Entrar
                  <ArrowRightIcon className="h-3.5 w-3.5" />
                </Link>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-3">
                <p className="text-sm text-ink/60">
                  Cuenta: <strong className="text-ink">{email}</strong>
                </p>
                <PasswordField label="Contraseña nueva" value={password} onChange={setPassword} placeholder="Mínimo 8 caracteres" />
                <PasswordField label="Repetir contraseña" value={confirmation} onChange={setConfirmation} placeholder="Otra vez" />

                {error && <p className="border border-red-900/20 bg-red-50 p-3 text-sm text-red-800">{error}</p>}

                <button type="submit" disabled={submitting} className="btn-solid w-full disabled:opacity-50">
                  {submitting ? 'Un momento…' : 'Guardar contraseña'}
                  <ArrowRightIcon className="h-3.5 w-3.5" />
                </button>
              </form>
            )}
          </div>
        </div>
      </section>
    </>
  )
}

function PasswordField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder: string
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-ink/50">{label}</span>
      <input
        type="password"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        required
        minLength={8}
        autoComplete="new-password"
        className="field"
      />
    </label>
  )
}
