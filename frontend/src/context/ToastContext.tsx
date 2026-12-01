import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import type { ReactNode } from 'react'

type Tone = 'success' | 'error' | 'info'

type Toast = {
  id: number
  message: string
  tone: Tone
}

type ToastContextValue = {
  toast: (message: string, tone?: Tone) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const toast = useCallback((message: string, tone: Tone = 'success') => {
    const id = Date.now() + Math.random()
    setToasts((current) => [...current, { id, message, tone }])
    window.setTimeout(() => {
      setToasts((current) => current.filter((item) => item.id !== id))
    }, 4200)
  }, [])

  const value = useMemo(() => ({ toast }), [toast])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-5 left-5 z-[80] flex w-[min(92vw,380px)] flex-col gap-2">
        {toasts.map((item) => (
          <div
            key={item.id}
            className={`pointer-events-auto border px-4 py-3 font-mono text-[11px] uppercase tracking-[0.12em] shadow-xl backdrop-blur ${
              item.tone === 'error'
                ? 'border-red-900/40 bg-red-950/95 text-red-100'
                : item.tone === 'info'
                  ? 'border-bone/20 bg-ink/95 text-bone'
                  : 'border-brass/40 bg-ink/95 text-brass'
            }`}
          >
            {item.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const context = useContext(ToastContext)

  if (!context) throw new Error('useToast debe usarse dentro de ToastProvider')

  return context
}
