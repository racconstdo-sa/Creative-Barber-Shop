import { useId, useState } from 'react'
import { PhoneInput } from './PhoneInput'
import type { FormEvent, ReactNode } from 'react'
import { ArrowRightIcon, EyeIcon, EyeSlashIcon } from '@heroicons/react/24/outline'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { api, ApiError } from '../lib/api'
import { GoogleAuthError, signInWithGoogle } from '../lib/googleAuth'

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

  const continueWithGoogle = async () => {
    setError(null)
    setNotice(null)
    let idToken: string
    try {
      idToken = await signInWithGoogle(googleClientId)
    } catch (cause) {
      if (cause instanceof GoogleAuthError && cause.code === 'popup-blocked') {
        const message = 'Tu navegador bloqueó la ventana de Google. Permití ventanas emergentes para este sitio y probá de nuevo.'
        setError(message)
        toast(message, 'error')
      } else if (cause instanceof GoogleAuthError && cause.code === 'invalid') {
        setError('No pudimos verificar la respuesta de Google. Probá de nuevo.')
      }
      // "cancelled" (cerró o rechazó) y "superseded" (volvió a tocar el botón): nada que avisar.
      return
    }

    setSubmitting(true)
    try {
      await loginWithGoogle(idToken)
      toast('Bienvenido.')
      onSuccess?.()
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos iniciar sesión con Google.'
      setError(message)
      toast(message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const switchMode = (next: typeof mode) => {
    setMode(next)
    setError(null)
    setNotice(null)
  }

  const heading = {
    login: ['Hola de nuevo.', allowRegister ? 'Entrá con tu correo o con Google.' : 'Entrá con la cuenta que te dio administración.'],
    register: ['Creá tu cuenta.', 'Tus turnos, tu QR y tus puntos en un solo lugar.'],
    forgot: ['Recuperá tu acceso.', 'Te mandamos un enlace para crear una contraseña nueva.'],
  }[mode]

  return (
    <div className={compact ? '' : 'border border-ink/15 bg-paper p-6 sm:p-8'}>
      {compact && (
        <div className="mb-7">
          <h2 className="font-display text-[28px] font-extrabold leading-tight tracking-[-0.03em] text-ink">
            {heading[0]}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-ink/55">{heading[1]}</p>
        </div>
      )}

      {allowRegister && mode !== 'forgot' && (
        <div role="tablist" aria-label="Entrar o crear cuenta" className="mb-6 grid grid-cols-2 border-b border-ink/15">
          {(['login', 'register'] as const).map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={mode === item}
              onClick={() => switchMode(item)}
              className={`relative pb-3 font-mono text-[11px] uppercase tracking-[0.16em] transition-colors after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:transition-colors ${
                mode === item ? 'text-ink after:bg-brass' : 'text-ink/45 after:bg-transparent hover:text-ink'
              }`}
            >
              {item === 'login' ? 'Entrar' : 'Crear cuenta'}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={submit} className="space-y-4">
        {mode === 'register' && (
          <>
            <Field
              label="Nombre completo"
              value={form.name}
              onChange={(value) => setForm({ ...form, name: value })}
              placeholder="Nombre y apellido"
              autoComplete="name"
              required
            />
            <label className="block">
              <FieldLabel>Teléfono (opcional)</FieldLabel>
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
          autoComplete="email"
          required
        />

        {mode !== 'forgot' && (
          <Field
            label="Contraseña"
            type="password"
            value={form.password}
            onChange={(value) => setForm({ ...form, password: value })}
            placeholder={mode === 'register' ? 'Mínimo 8 caracteres' : 'Tu contraseña'}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            minLength={mode === 'register' ? 8 : undefined}
            required
            aside={
              mode === 'login' && (
                <button
                  type="button"
                  onClick={() => switchMode('forgot')}
                  className="text-[12px] text-ink/50 underline-offset-4 transition-colors hover:text-ink hover:underline"
                >
                  ¿La olvidaste?
                </button>
              )
            }
          />
        )}

        {mode === 'register' && (
          <Field
            label="Repetir contraseña"
            type="password"
            value={form.password_confirmation}
            onChange={(value) => setForm({ ...form, password_confirmation: value })}
            placeholder="Otra vez"
            autoComplete="new-password"
            required
          />
        )}

        {error && (
          <p role="alert" className="border-l-2 border-red-700 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="border-l-2 border-brass bg-paper px-4 py-3 text-sm text-ink/80">
            {notice}
          </p>
        )}

        <button type="submit" disabled={submitting} className="btn-solid mt-2 w-full py-4 disabled:opacity-50">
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
            onClick={() => switchMode('login')}
            className="w-full pt-1 text-center font-mono text-[10px] uppercase tracking-[0.16em] text-ink/50 transition-colors hover:text-ink"
          >
            ← Volver a entrar
          </button>
        )}

        {googleClientId && mode !== 'forgot' && (
          <div className="pt-3">
            <div className="mb-4 flex items-center gap-4">
              <span className="h-px flex-1 bg-ink/15" />
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink/40">o</span>
              <span className="h-px flex-1 bg-ink/15" />
            </div>
            <button
              type="button"
              onClick={() => void continueWithGoogle()}
              disabled={submitting}
              className="btn-outline w-full gap-3 bg-paper py-4 disabled:opacity-50"
            >
              <GoogleLogo />
              {mode === 'register' ? 'Registrarme con Google' : 'Continuar con Google'}
            </button>
            <p className="mt-3 text-center text-[12px] leading-relaxed text-ink/45">
              {allowRegister
                ? 'Con Google entrás o creás tu cuenta. Solo usamos tu nombre y tu correo.'
                : 'Usá la cuenta de Google con la que te dieron acceso.'}
            </p>
          </div>
        )}
      </form>
    </div>
  )
}

/** Logo oficial de Google ("G" de cuatro colores). */
function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className="h-[18px] w-[18px] shrink-0">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}

function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <span className="mb-2 block font-mono text-[10px] uppercase tracking-[0.16em] text-ink/60">{children}</span>
  )
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  required = false,
  autoComplete,
  minLength,
  aside,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  type?: string
  required?: boolean
  autoComplete?: string
  minLength?: number
  aside?: ReactNode
}) {
  const [visible, setVisible] = useState(false)
  const id = useId()
  const isPassword = type === 'password'

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id}>
          <FieldLabel>{label}</FieldLabel>
        </label>
        {aside}
      </div>
      <div className="relative">
        <input
          id={id}
          type={isPassword && visible ? 'text' : type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          required={required}
          autoComplete={autoComplete}
          minLength={minLength}
          className={`field bg-paper ${isPassword ? 'pr-12' : ''}`}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setVisible((current) => !current)}
            aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            aria-pressed={visible}
            className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-ink/40 transition-colors hover:text-ink"
          >
            {visible ? <EyeSlashIcon className="h-[18px] w-[18px]" /> : <EyeIcon className="h-[18px] w-[18px]" />}
          </button>
        )}
      </div>
    </div>
  )
}
