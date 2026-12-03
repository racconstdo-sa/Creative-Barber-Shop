import { useEffect, useRef, useState } from 'react'
import { PhoneInput } from './PhoneInput'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRightIcon } from '@heroicons/react/24/outline'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { api, ApiError } from '../lib/api'

type Props = {
  allowRegister?: boolean
  onSuccess?: () => void
  compact?: boolean
}

export function AuthForm({ allowRegister = true, onSuccess, compact = false }: Props) {
  const { login, register, loginWithGoogle } = useAuth()
  const { toast } = useToast()

  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login')
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    password_confirmation: '',
  })
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const googleRef = useRef<HTMLDivElement>(null)
  const googleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '' 

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    setNotice(null)

    try {
      if (mode === 'forgot') {
        const res = await api.forgotPassword(form.email)
        setNotice(res.message)
        return
      }
      if (mode === 'login') {
        await login(form.email, form.password)
        toast('Bienvenido de vuelta.')
      } else {
        await register({
          name: form.name,
          email: form.email,
          phone: form.phone || undefined,
          password: form.password,
          password_confirmation: form.password_confirmation,
        })
        toast('Cuenta creada. Ya podés sumar puntos.')
      }
      onSuccess?.()
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos completar la operación.'
      setError(message)
      toast(message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  useEffect(() => {
    if (!googleClientId || !googleRef.current) return
    const init = () => {
      const google = (window as any).google
      if (!google?.accounts?.id || !googleRef.current) return
      googleRef.current.innerHTML = ''
      google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (response: { credential?: string }) => {
          if (!response.credential) return
          setSubmitting(true)
          setError(null)
          try {
            await loginWithGoogle(response.credential)
            toast('Bienvenido.')
            onSuccess?.()
          } catch (cause) {
            const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos iniciar sesión con Google.'
            setError(message)
            toast(message, 'error')
          } finally {
            setSubmitting(false)
          }
        },
      })
      google.accounts.id.renderButton(googleRef.current, {
        theme: 'outline',
        size: 'large',
        shape: 'rectangular',
        width: Math.min(googleRef.current.offsetWidth || 360, 400),
        text: mode === 'login' ? 'signin_with' : 'signup_with',
        locale: 'es',
      })
    }

    if ((window as any).google?.accounts?.id) {
      init()
      return
    }
    const existing = document.querySelector('script[data-google-gis="1"]') as HTMLScriptElement | null
    if (existing) {
      existing.addEventListener('load', init)
      return () => existing.removeEventListener('load', init)
    }
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.defer = true
    script.dataset.googleGis = '1'
    script.onload = init
    document.head.appendChild(script)
  }, [googleClientId, loginWithGoogle, mode, onSuccess, toast])

  return (
    <div className={compact ? '' : 'border border-ink/15 bg-paper p-6 sm:p-8'}>
      {allowRegister && (
        <div className="mb-6 flex gap-1 border border-ink/15 p-1">
          {(['login', 'register'] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                setMode(item)
                setError(null)
                setNotice(null)
              }}
              className={`flex-1 py-2 font-mono text-[10px] uppercase tracking-[0.14em] transition-colors ${
                mode === item ? 'bg-ink text-bone' : 'text-ink/50 hover:text-ink'
              }`}
            >
              {item === 'login' ? 'Entrar' : 'Crear cuenta'}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={submit} className="space-y-3">
        {mode === 'register' && (
          <>
            <Field
              label="Nombre completo"
              value={form.name}
              onChange={(value) => setForm({ ...form, name: value })}
              placeholder="Nombre y apellido"
              required
            />
            <label className="block">
              <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-ink/50">
                Teléfono (opcional)
              </span>
              <PhoneInput value={form.phone} onChange={(value) => setForm({ ...form, phone: value })} />
            </label>
          </>
        )}

        <Field
          label="Correo"
          type="email"
          value={form.email}
          onChange={(value) => setForm({ ...form, email: value })}
          placeholder="vos@correo.com"
          required
        />

        {mode === 'forgot' && (
          <p className="text-sm leading-relaxed text-ink/60">
            Escribí el correo de tu cuenta y te mandamos un enlace para crear una contraseña nueva.
          </p>
        )}

        {mode !== 'forgot' && (
          <Field
            label="Contraseña"
            type="password"
            value={form.password}
            onChange={(value) => setForm({ ...form, password: value })}
            placeholder="Mínimo 8 caracteres"
            required
          />
        )}

        {mode === 'login' && (
          <button
            type="button"
            onClick={() => {
              setMode('forgot')
              setError(null)
              setNotice(null)
            }}
            className="text-[11px] text-ink/50 underline underline-offset-4 hover:text-ink"
          >
            ¿Olvidaste tu contraseña?
          </button>
        )}

        {mode === 'register' && (
          <Field
            label="Repetir contraseña"
            type="password"
            value={form.password_confirmation}
            onChange={(value) => setForm({ ...form, password_confirmation: value })}
            placeholder="Otra vez"
            required
          />
        )}

        {error && <p className="border border-red-900/20 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {notice && <p className="border border-ink/15 bg-bone p-3 text-sm text-ink/80">{notice}</p>}

        <button type="submit" disabled={submitting} className="btn-solid w-full disabled:opacity-50">
          {submitting
            ? 'Un momento…'
            : mode === 'login'
              ? 'Entrar'
              : mode === 'forgot'
                ? 'Enviarme el enlace'
                : 'Crear mi cuenta'}
          <ArrowRightIcon className="h-3.5 w-3.5" />
        </button>

        {mode === 'forgot' && (
          <button
            type="button"
            onClick={() => {
              setMode('login')
              setError(null)
              setNotice(null)
            }}
            className="w-full text-center text-[11px] text-ink/50 underline underline-offset-4 hover:text-ink"
          >
            Volver a entrar
          </button>
        )}

        {googleClientId && mode !== 'forgot' && (
          <div className="pt-2">
            <div className="mb-3 flex items-center gap-3">
              <span className="h-px flex-1 bg-ink/10" />
              <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-ink/35">o</span>
              <span className="h-px flex-1 bg-ink/10" />
            </div>
            <div ref={googleRef} className="min-h-[44px]" />
            <p className="mt-2 text-[11px] leading-relaxed text-ink/40">
              Podés entrar o crear tu cuenta con Google. Solo usamos tu nombre y correo.
            </p>
          </div>
        )}
      </form>

      {mode === 'login' && (
        <p className="mt-5 border-t border-ink/10 pt-4 text-[11px] leading-relaxed text-ink/45">
          ¿Sos del equipo?{' '}
          <Link to="/panel" className="underline underline-offset-4">
            Entrá al panel
          </Link>
          .
        </p>
      )}
    </div>
  )
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  required = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  type?: string
  required?: boolean
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-ink/50">
        {label}
      </span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        required={required}
        className="field"
      />
    </label>
  )
}
