/**
 * Inicio de sesión con Google con un botón propio.
 *
 * El botón oficial de Google muestra "Continuar como <cuenta>" si el navegador ya tiene una sesión
 * abierta, y no hay forma de apagarlo. Acá se abre la ventana de Google con prompt=select_account,
 * que siempre pide elegir la cuenta. Google vuelve a /auth/google con un ID token (el mismo que
 * daba el botón oficial: el backend lo valida igual) y esa página se lo pasa a esta ventana por
 * localStorage, que funciona aunque Google corte el vínculo entre las dos ventanas.
 */

export const GOOGLE_CALLBACK_PATH = '/auth/google'
const MESSAGE_KEY = 'cbs-google-auth'

export type GoogleAuthMessage = { state: string; idToken?: string; error?: string }

export class GoogleAuthError extends Error {
  constructor(public readonly code: 'popup-blocked' | 'cancelled' | 'invalid' | 'superseded') {
    super(code)
  }
}

export const googleRedirectUri = () => `${window.location.origin}${GOOGLE_CALLBACK_PATH}`

function randomToken(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Lee el "nonce" del ID token (sin validar la firma: eso lo hace el backend). */
function tokenNonce(idToken: string): string | null {
  try {
    const payload = idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return (JSON.parse(atob(payload.padEnd(payload.length + ((4 - (payload.length % 4)) % 4), '='))) as { nonce?: string })
      .nonce ?? null
  } catch {
    return null
  }
}

let cancelPrevious: (() => void) | null = null

/** Abre la ventana de Google y devuelve el ID token de la cuenta elegida. */
export function signInWithGoogle(clientId: string): Promise<string> {
  cancelPrevious?.()

  const state = randomToken()
  const nonce = randomToken()
  const url = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: clientId,
    redirect_uri: googleRedirectUri(),
    response_type: 'id_token',
    scope: 'openid email profile',
    prompt: 'select_account',
    state,
    nonce,
  })}`

  const width = 480
  const height = 640
  const left = Math.max(0, window.screenX + (window.outerWidth - width) / 2)
  const top = Math.max(0, window.screenY + (window.outerHeight - height) / 2)
  const popup = window.open(url, 'google-login', `width=${width},height=${height},left=${left},top=${top}`)
  if (!popup) return Promise.reject(new GoogleAuthError('popup-blocked'))

  return new Promise<string>((resolve, reject) => {
    const cleanup = () => {
      window.removeEventListener('storage', onStorage)
      if (cancelPrevious === cancel) cancelPrevious = null
    }
    const cancel = () => {
      cleanup()
      reject(new GoogleAuthError('superseded'))
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key !== MESSAGE_KEY || !event.newValue) return
      let message: GoogleAuthMessage
      try {
        message = JSON.parse(event.newValue) as GoogleAuthMessage
      } catch {
        return
      }
      if (message.state !== state) return
      cleanup()
      if (message.error || !message.idToken) reject(new GoogleAuthError('cancelled'))
      else if (tokenNonce(message.idToken) !== nonce) reject(new GoogleAuthError('invalid'))
      else resolve(message.idToken)
    }
    // Si se cierra la ventana sin elegir cuenta no llega ningún aviso: la promesa queda
    // pendiente y se descarta al volver a tocar el botón.
    cancelPrevious = cancel
    window.addEventListener('storage', onStorage)
  })
}

/** En /auth/google: pasa el resultado a la ventana que abrió el inicio de sesión. */
export function publishGoogleResult(hash: string): GoogleAuthMessage | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const state = params.get('state')
  if (!state) return null
  const message: GoogleAuthMessage = {
    state,
    idToken: params.get('id_token') ?? undefined,
    error: params.get('error') ?? undefined,
  }
  // Solo hace falta el evento "storage" en la otra ventana: el token no queda guardado.
  localStorage.setItem(MESSAGE_KEY, JSON.stringify(message))
  localStorage.removeItem(MESSAGE_KEY)
  return message
}
