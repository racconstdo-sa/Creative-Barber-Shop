/* Service worker de Creative Barber Shop.
 * - Páginas: red primero; sin conexión, la app (index.html) guardada.
 * - Archivos estáticos (/assets con hash, fuentes, íconos, fotos): caché primero.
 * - La API nunca se guarda acá: los datos sin conexión los maneja la app
 *   (copia local de Mi cuenta), así no se sirven datos de otra sesión.
 * Subí VERSION cuando cambie esta lógica; los assets nuevos traen otro hash solos.
 */
const VERSION = 'v1'
const SHELL_CACHE = `cn-shell-${VERSION}`
const STATIC_CACHE = `cn-static-${VERSION}`
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png']
const STATIC_PATHS = ['/assets/', '/fonts/', '/icons/', '/media/']
const MAX_STATIC_ENTRIES = 120

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('cn-') && ![SHELL_CACHE, STATIC_CACHE].includes(key)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return // API en otro dominio, Google, etc.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/storage/')) return

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage(request))
    return
  }

  if (STATIC_PATHS.some((prefix) => url.pathname.startsWith(prefix))) {
    event.respondWith(cacheFirst(request))
  }
})

async function networkFirstPage(request) {
  try {
    const response = await fetch(request)
    if (response.ok) {
      const cache = await caches.open(SHELL_CACHE)
      cache.put('/index.html', response.clone())
    }
    return response
  } catch {
    const cached = (await caches.match('/index.html')) || (await caches.match('/'))
    return cached || new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request)
  if (cached) return cached

  const response = await fetch(request)
  if (response.ok && response.type === 'basic') {
    const cache = await caches.open(STATIC_CACHE)
    await cache.put(request, response.clone())
    trim(cache)
  }
  return response
}

async function trim(cache) {
  const keys = await cache.keys()
  if (keys.length > MAX_STATIC_ENTRIES) {
    await Promise.all(keys.slice(0, keys.length - MAX_STATIC_ENTRIES).map((key) => cache.delete(key)))
  }
}
