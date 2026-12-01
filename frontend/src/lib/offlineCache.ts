// Copia local de los últimos datos de la cuenta para mostrarlos sin conexión
// (p. ej. el QR del turno desde la app instalada). Todo en try/catch: en modo
// privado o con el almacenamiento bloqueado simplemente no hay copia.

const PREFIX = 'cn_offline_'

type Entry<T> = { savedAt: string; data: T }

export function saveOffline<T>(key: string, data: T): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ savedAt: new Date().toISOString(), data } satisfies Entry<T>))
  } catch {
    // sin almacenamiento disponible
  }
}

export function readOffline<T>(key: string): Entry<T> | null {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    return raw ? (JSON.parse(raw) as Entry<T>) : null
  } catch {
    return null
  }
}

export function clearOffline(): void {
  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith(PREFIX))
      .forEach((key) => localStorage.removeItem(key))
  } catch {
    // sin almacenamiento disponible
  }
}

/** Error de red (sin conexión o servidor inalcanzable), no una respuesta del API. */
export function isNetworkError(cause: unknown): boolean {
  return (typeof navigator !== 'undefined' && navigator.onLine === false) || (cause instanceof Error && 'status' in cause && (cause as { status: number }).status === 0)
}
