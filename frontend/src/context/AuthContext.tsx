import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { Dispatch, ReactNode, SetStateAction } from 'react'
import { api, ApiError, SESSION_EXPIRED_EVENT, tokenStore } from '../lib/api'
import { clearOffline, isNetworkError, readOffline, saveOffline } from '../lib/offlineCache'
import type { User } from '../types'
import { useToast } from './ToastContext'

type AuthContextValue = {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<User>
  register: (payload: {
    name: string
    email: string
    phone?: string
    password: string
    password_confirmation: string
  }) => Promise<User>
  loginWithGoogle: (credential: string) => Promise<User>
  logout: () => Promise<void>
  refresh: () => Promise<void>
  setUser: Dispatch<SetStateAction<User | null>>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const { toast } = useToast()

  const refresh = useCallback(async () => {
    if (!tokenStore.get()) {
      setUser(null)
      setLoading(false)
      return
    }

    try {
      const data = await api.me()
      const fresh = { ...data.user, points: data.balance }
      setUser(fresh)
      saveOffline('user', fresh)
    } catch (cause) {
      if (isNetworkError(cause)) {
        // Sin conexión: se mantiene la sesión con la última copia conocida.
        setUser(readOffline<User>('user')?.data ?? null)
      } else {
        tokenStore.clear()
        clearOffline()
        setUser(null)
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // La API rechazó la sesión (venció o se inició sesión en otro lado): se cierra acá también,
  // así las páginas privadas vuelven a mostrar el formulario de ingreso en vez de errores.
  useEffect(() => {
    const onExpired = () => {
      clearOffline()
      setUser(null)
      toast('Tu sesión se cerró. Iniciá sesión de nuevo para continuar.', 'info')
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired)
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired)
  }, [toast])

  const login = useCallback(async (email: string, password: string) => {
    const data = await api.login(email, password)
    tokenStore.set(data.token)
    setUser({ ...data.user, points: data.user.points ?? 0 })
    return data.user
  }, [])

  const register = useCallback(
    async (payload: {
      name: string
      email: string
      phone?: string
      password: string
      password_confirmation: string
    }) => {
      const data = await api.register(payload)
      tokenStore.set(data.token)
      setUser({ ...data.user, points: 0 })
      return data.user
    },
    [],
  )

  const loginWithGoogle = useCallback(async (credential: string) => {
    const data = await api.googleAuth(credential)
    tokenStore.set(data.token)
    setUser({ ...data.user, points: data.user.points ?? 0 })
    return data.user
  }, [])

  const logout = useCallback(async () => {
    try {
      await api.logout()
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
    } finally {
      tokenStore.clear()
      clearOffline()
      setUser(null)
    }
  }, [])

  const value = useMemo(
    () => ({ user, loading, login, register, loginWithGoogle, logout, refresh, setUser }),
    [user, loading, login, register, loginWithGoogle, logout, refresh],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) throw new Error('useAuth debe usarse dentro de AuthProvider')

  return context
}
