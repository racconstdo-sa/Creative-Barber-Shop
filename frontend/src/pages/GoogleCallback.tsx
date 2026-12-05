import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { publishGoogleResult } from '../lib/googleAuth'

/**
 * /auth/google: Google vuelve acá (en la ventana que abrió el botón) con el resultado.
 * Se lo pasa a la ventana del sitio y se cierra sola.
 */
export function GoogleCallback() {
  const [status, setStatus] = useState<'working' | 'done' | 'error'>('working')

  useEffect(() => {
    const message = publishGoogleResult(window.location.hash)
    // El token no queda en la barra de direcciones ni en el historial.
    window.history.replaceState(null, '', window.location.pathname)
    if (!message) {
      setStatus('error')
      return
    }
    setStatus(message.idToken ? 'done' : 'error')
    window.close()
  }, [])

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink px-6 text-center text-bone">
      <div className="max-w-sm">
        <p className="eyebrow text-brass">Google</p>
        <p className="mt-4 font-display text-2xl font-extrabold tracking-tight">
          {status === 'working' ? 'Un momento…' : status === 'done' ? 'Listo.' : 'No se completó el inicio de sesión.'}
        </p>
        {status !== 'working' && (
          <p className="mt-3 text-sm leading-relaxed text-bone/60">
            Ya podés cerrar esta ventana y volver al sitio.{' '}
            <Link to="/cuenta" className="text-bone underline underline-offset-4">
              Ir a Mi cuenta
            </Link>
          </p>
        )}
      </div>
    </div>
  )
}
