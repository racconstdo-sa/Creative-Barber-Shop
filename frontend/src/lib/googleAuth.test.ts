import { afterEach, describe, expect, it, vi } from 'vitest'
import { GoogleAuthError, publishGoogleResult, signInWithGoogle } from './googleAuth'

const fakeIdToken = (payload: Record<string, unknown>) =>
  `header.${btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.firma`

function openGoogle() {
  const open = vi.spyOn(window, 'open').mockReturnValue({} as Window)
  const promise = signInWithGoogle('cliente-123')
  const url = new URL(open.mock.calls[0][0] as string)
  return { promise, url, state: url.searchParams.get('state')!, nonce: url.searchParams.get('nonce')! }
}

function answer(message: Record<string, unknown>) {
  window.dispatchEvent(new StorageEvent('storage', { key: 'cbs-google-auth', newValue: JSON.stringify(message) }))
}

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('inicio de sesión con Google', () => {
  it('siempre pide elegir la cuenta y vuelve a /auth/google', () => {
    const { url, promise } = openGoogle()
    promise.catch(() => {})

    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(url.searchParams.get('prompt')).toBe('select_account')
    expect(url.searchParams.get('response_type')).toBe('id_token')
    expect(url.searchParams.get('client_id')).toBe('cliente-123')
    expect(url.searchParams.get('redirect_uri')).toBe(`${window.location.origin}/auth/google`)
  })

  it('devuelve el ID token cuando coinciden el state y el nonce', async () => {
    const { promise, state, nonce } = openGoogle()
    answer({ state: 'otro', idToken: fakeIdToken({ nonce }) }) // de otro intento: se ignora
    answer({ state, idToken: fakeIdToken({ nonce }) })

    await expect(promise).resolves.toBe(fakeIdToken({ nonce }))
  })

  it('rechaza un token con otro nonce', async () => {
    const { promise, state } = openGoogle()
    answer({ state, idToken: fakeIdToken({ nonce: 'trucho' }) })

    await expect(promise).rejects.toMatchObject({ code: 'invalid' })
  })

  it('si el navegador bloquea la ventana, lo avisa', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    await expect(signInWithGoogle('cliente-123')).rejects.toBeInstanceOf(GoogleAuthError)
  })

  it('la página de vuelta publica el resultado y no deja el token guardado', () => {
    const seen: string[] = []
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      seen.push(`${key}=${value}`)
    })

    expect(publishGoogleResult('#state=abc&id_token=tok')).toEqual({ state: 'abc', idToken: 'tok', error: undefined })
    expect(seen[0]).toContain('"idToken":"tok"')
    setItem.mockRestore()
    expect(localStorage.getItem('cbs-google-auth')).toBeNull()
    expect(publishGoogleResult('')).toBeNull()
  })
})
