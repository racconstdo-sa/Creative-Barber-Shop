// Servicio interno de WhatsApp (Baileys: WebSocket directo, sin navegador). Solo escucha
// en la red de Docker;
// el backend lo llama con el token compartido (cabecera X-Whatsapp-Token).
//
//   GET  /status                   → { status, qr, me, queue }
//                                    status: starting | qr_pending | connected | disconnected
//   POST /send {to, message, ref, image?}  → 202 { queued, position }   (409 si no hay sesión)
//                                    image: { mimetype, data (base64), filename } → sale como
//                                    foto con el mensaje de pie (si la foto falla, solo texto)
//   POST /logout                   → desvincula el número y genera un QR nuevo
//
// Los mensajes no salen al instante: van a una cola que manda uno a la vez, con una
// pausa al azar entre cada uno y un tope por hora y por día, para que el número no
// parezca un envío masivo. La cola se guarda en disco y sobrevive a un reinicio.
// Cuando un mensaje sale (o falla) se avisa al backend en WEBHOOK_URL con su ref.
import fs from 'node:fs'
import crypto from 'node:crypto'
import express from 'express'
import QRCode from 'qrcode'
import pino from 'pino'
import {
  makeWASocket, useMultiFileAuthState, makeCacheableSignalKeyStore,
  DisconnectReason, Browsers, jidNormalizedUser,
} from 'baileys'

const TOKEN = process.env.WHATSAPP_TOKEN ?? ''
const WEBHOOK_URL = process.env.WEBHOOK_URL ?? ''
const PORT = Number(process.env.PORT ?? 3000)
const DATA_DIR = process.env.DATA_DIR ?? '/data'
const QUEUE_FILE = `${DATA_DIR}/queue.json`
// Credenciales de la sesión vinculada (Baileys). La carpeta "session" anterior era
// de whatsapp-web.js y no sirve: al cambiar de librería hay que volver a escanear el QR.
const AUTH_DIR = `${DATA_DIR}/auth`
// Perfil de Chromium de la versión anterior (whatsapp-web.js): ya no sirve y ocupa espacio.
if (fs.existsSync(`${DATA_DIR}/session`)) {
  try {
    fs.rmSync(`${DATA_DIR}/session`, { recursive: true, force: true })
    console.log('Se borró la sesión vieja de whatsapp-web.js: hay que escanear el QR otra vez.')
  } catch (e) { console.warn('No se pudo borrar la sesión vieja:', e.message) }
}
// Las fotos se guardan aparte (una vez por contenido) para no inflar la cola.
const MEDIA_DIR = `${DATA_DIR}/media`
fs.mkdirSync(MEDIA_DIR, { recursive: true })
const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

const num = (name, fallback) => {
  const value = Number(process.env[name])
  return Number.isFinite(value) && value >= 0 ? value : fallback
}
const MIN_DELAY = num('WA_MIN_DELAY_SECONDS', 20) * 1000
const MAX_DELAY = Math.max(num('WA_MAX_DELAY_SECONDS', 45) * 1000, MIN_DELAY)
const MAX_PER_HOUR = num('WA_MAX_PER_HOUR', 40)
const MAX_PER_DAY = num('WA_MAX_PER_DAY', 250)
const MAX_AGE = num('WA_MAX_QUEUE_HOURS', 12) * 3600 * 1000
const MAX_TRIES = 3

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const randomDelay = () => MIN_DELAY + Math.floor(Math.random() * (MAX_DELAY - MIN_DELAY + 1))

const state = { status: 'starting', qr: null, me: null }
let sock = null
const logger = pino({ level: process.env.WA_LOG_LEVEL ?? 'warn' })

// ── Aviso al backend ────────────────────────────────────────────────────────
async function report(payload) {
  if (!WEBHOOK_URL) return
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const res = await fetch(WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Whatsapp-Token': TOKEN },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000),
      })
      if (res.ok) return
      console.error(`El backend respondió ${res.status} al aviso ${payload.type}.`)
    } catch (e) {
      console.error('No se pudo avisar al backend:', e.message)
    }
    await sleep(3000 * attempt) // 3, 6, 9… s: aguanta ~1 minuto a que el backend arranque
  }
}

function setStatus(status, extra = {}) {
  const changed = state.status !== status
  Object.assign(state, { status }, extra)
  if (changed) {
    console.log('Estado:', status)
    report({ type: 'status', status, me: state.me })
  }
}

// ── Cola persistente ────────────────────────────────────────────────────────
let queue = []
try {
  queue = JSON.parse(fs.readFileSync(QUEUE_FILE, 'utf8'))
  if (!Array.isArray(queue)) queue = []
  if (queue.length) console.log(`Cola recuperada: ${queue.length} mensaje(s).`)
} catch { /* sin cola guardada */ }

function saveQueue() {
  try {
    fs.writeFileSync(`${QUEUE_FILE}.tmp`, JSON.stringify(queue))
    fs.renameSync(`${QUEUE_FILE}.tmp`, QUEUE_FILE)
  } catch (e) {
    console.error('No se pudo guardar la cola:', e.message)
  }
}

const sentAt = [] // marcas de tiempo de los envíos de las últimas 24 h
let nextSendAt = 0

/** Milisegundos hasta que el tope por hora/día deje mandar otro mensaje (0 = ya). */
function waitForLimits(now) {
  while (sentAt.length && sentAt[0] <= now - 86400000) sentAt.shift()
  let wait = 0
  if (MAX_PER_DAY > 0 && sentAt.length >= MAX_PER_DAY) {
    wait = Math.max(wait, sentAt[sentAt.length - MAX_PER_DAY] + 86400000 - now)
  }
  const lastHour = sentAt.filter((t) => t > now - 3600000)
  if (MAX_PER_HOUR > 0 && lastHour.length >= MAX_PER_HOUR) {
    wait = Math.max(wait, lastHour[lastHour.length - MAX_PER_HOUR] + 3600000 - now)
  }
  return wait
}

// Mensajes enviados recientes: WhatsApp a veces pide reenviarlos (el teléfono del
// cliente no pudo descifrarlos) y Baileys los busca aquí con getMessage.
const sentMessages = new Map()
function rememberSent(msg) {
  if (!msg?.key?.id || !msg.message) return
  sentMessages.set(msg.key.id, msg.message)
  if (sentMessages.size > 500) sentMessages.delete(sentMessages.keys().next().value)
}

async function deliver(item) {
  const [found] = (await sock.onWhatsApp(item.to)) ?? []
  if (!found?.exists) {
    const error = new Error(`El número +${item.to} no tiene WhatsApp.`)
    error.permanent = true
    throw error
  }
  const jid = found.jid
  // Escribir "como una persona": marca de escribiendo y una pausa según el largo.
  try {
    await sock.presenceSubscribe(jid)
    await sock.sendPresenceUpdate('composing', jid)
    await sleep(Math.min(1500 + item.message.length * 35, 7000))
    await sock.sendPresenceUpdate('paused', jid)
  } catch { /* si no se puede mostrar "escribiendo" se manda igual */ }
  const image = loadImage(item.image)
  const sent = image
    ? await sock.sendMessage(jid, { image: image.bytes, mimetype: image.mimetype, caption: item.message })
    : await sock.sendMessage(jid, { text: item.message })
  rememberSent(sent)
  return sent?.key?.id ?? null
}

/** Guarda la foto y devuelve su referencia para la cola, o null si no sirve. */
function storeImage(image) {
  const ext = IMAGE_TYPES[image?.mimetype]
  if (!ext || typeof image.data !== 'string' || !image.data) return null
  const bytes = Buffer.from(image.data, 'base64')
  if (!bytes.length) return null
  const file = `${crypto.createHash('sha1').update(bytes).digest('hex')}.${ext}`
  if (!fs.existsSync(`${MEDIA_DIR}/${file}`)) fs.writeFileSync(`${MEDIA_DIR}/${file}`, bytes)
  return { file, mimetype: image.mimetype, filename: String(image.filename ?? `portada.${ext}`).slice(0, 100) }
}

function loadImage(ref) {
  if (!ref?.file) return null
  try {
    return { bytes: fs.readFileSync(`${MEDIA_DIR}/${ref.file}`), mimetype: ref.mimetype }
  } catch (e) {
    console.warn('No se encontró la foto, sale solo el texto:', e.message)
    return null
  }
}

async function worker() {
  for (;;) {
    try {
      const now = Date.now()

      // Lo que esperó demasiado (p. ej. el teléfono quedó sin sesión) ya no se manda:
      // un recordatorio de hace medio día no sirve y molestaría.
      const expired = queue.filter((item) => now - item.added_at > MAX_AGE)
      if (expired.length) {
        queue = queue.filter((item) => now - item.added_at <= MAX_AGE)
        saveQueue()
        for (const item of expired) report({ type: 'result', ref: item.ref, status: 'expired', error: 'Esperó demasiado en la cola sin poder salir.' })
      }

      if (state.status !== 'connected' || queue.length === 0) { await sleep(2000); continue }
      const wait = Math.max(nextSendAt - now, waitForLimits(now))
      if (wait > 0) { await sleep(Math.min(wait, 5000)); continue }

      const item = queue[0]
      try {
        const messageId = await deliver(item)
        queue.shift()
        saveQueue()
        sentAt.push(Date.now())
        console.log(`Enviado ${item.ref ?? ''} a +${item.to}. Quedan ${queue.length}.`)
        report({ type: 'result', ref: item.ref, status: 'sent', message_id: messageId })
      } catch (e) {
        item.tries = (item.tries ?? 0) + 1
        const give_up = e.permanent || item.tries >= MAX_TRIES
        console.warn(`Falló ${item.ref ?? ''} (+${item.to}), intento ${item.tries}: ${e.message}`)
        queue.shift()
        if (give_up) {
          report({ type: 'result', ref: item.ref, status: 'failed', error: e.message })
        } else {
          queue.push(item) // al final, para no trabar al resto
        }
        saveQueue()
      }
      nextSendAt = Date.now() + randomDelay()
    } catch (e) {
      console.error('Error en la cola:', e.message)
      await sleep(5000)
    }
  }
}

// ── Cliente de WhatsApp (Baileys) ───────────────────────────────────────────
let generation = 0 // cada socket nuevo invalida los eventos del anterior
let reconnectTimer = null
let failures = 0

function scheduleStart(delay) {
  clearTimeout(reconnectTimer)
  reconnectTimer = setTimeout(() => { start().catch((e) => {
    console.error('No arrancó WhatsApp:', e.message)
    setStatus('disconnected', { qr: null })
    scheduleStart(15000)
  }) }, delay)
}

function closeSocket() {
  generation++
  const old = sock
  sock = null
  try { old?.ev.removeAllListeners() } catch { /* nada */ }
  try { old?.end(undefined) } catch { /* ya estaba cerrado */ }
}

function wipeAuth() {
  try { fs.rmSync(AUTH_DIR, { recursive: true, force: true }) } catch (e) { console.warn('No se pudo borrar la sesión:', e.message) }
}

async function start() {
  closeSocket()
  const gen = generation
  fs.mkdirSync(AUTH_DIR, { recursive: true })
  const { state: auth, saveCreds } = await useMultiFileAuthState(AUTH_DIR)
  if (gen !== generation) return

  sock = makeWASocket({
    auth: { creds: auth.creds, keys: makeCacheableSignalKeyStore(auth.keys, logger) },
    logger,
    browser: Browsers.ubuntu('Chrome'),
    // Solo enviamos avisos: sin historial completo ni aparecer "en línea" (así el
    // teléfono del local sigue recibiendo sus notificaciones normales). La
    // sincronización mínima por defecto se deja: Baileys la necesita para los LID.
    markOnlineOnConnect: false,
    syncFullHistory: false,
    getMessage: async (key) => sentMessages.get(key.id),
  })
  const current = sock

  current.ev.on('creds.update', saveCreds)
  current.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (gen !== generation) return

    if (qr) {
      state.qr = await QRCode.toDataURL(qr, { margin: 1, width: 320 })
      setStatus('qr_pending')
    }

    if (connection === 'open') {
      failures = 0
      nextSendAt = Date.now() + 5000 // un respiro antes del primer envío
      const id = current.user?.id ? jidNormalizedUser(current.user.id) : ''
      setStatus('connected', { qr: null, me: { number: id.split('@')[0] || null, name: current.user?.name ?? current.user?.notify ?? null } })
    }

    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode
      const paired = Boolean(auth.creds.me)
      if (code === DisconnectReason.loggedOut || code === DisconnectReason.badSession) {
        // Desvinculado desde el teléfono (o sesión corrupta): sesión nueva y QR nuevo.
        console.warn(`Sesión cerrada por WhatsApp (${code}). Se pide un QR nuevo.`)
        wipeAuth()
        setStatus('disconnected', { qr: null, me: null })
        scheduleStart(2000)
        return
      }
      if (code === DisconnectReason.connectionReplaced) {
        // Otra instancia abrió la misma sesión: no pelear por ella en bucle.
        console.warn('La sesión se abrió en otro lado (440). Reintento en 1 minuto.')
        setStatus('disconnected', { qr: null, me: null })
        scheduleStart(60000)
        return
      }
      if (code === DisconnectReason.restartRequired) {
        // Normal justo después de escanear el QR.
        setStatus('starting', { qr: null })
        scheduleStart(0)
        return
      }
      // Sin vincular y el QR venció: se genera otro. Vinculado: corte de red, reintento
      // con espera creciente (máx. 1 minuto).
      failures++
      const delay = paired ? Math.min(60000, 2000 * 2 ** Math.min(failures - 1, 5)) : 1000
      console.warn(`Conexión cerrada (${code ?? 'sin código'}). Reintento en ${Math.round(delay / 1000)} s.`)
      // Sin vincular, el estado sigue en "qr_pending": el QR nuevo llega en un segundo.
      if (paired) setStatus('disconnected', { qr: null })
      scheduleStart(delay)
    }
  })
}

// ── API interna ─────────────────────────────────────────────────────────────
const app = express()
app.use(express.json({ limit: '6mb' })) // por las fotos en base64
app.use((req, res, next) => {
  if (!TOKEN || req.get('X-Whatsapp-Token') !== TOKEN) return res.status(401).json({ message: 'Token inválido.' })
  next()
})

app.get('/status', (req, res) => {
  res.json({
    ...state,
    queue: {
      pending: queue.length,
      next_send_in: queue.length ? Math.max(0, Math.ceil(Math.max(nextSendAt - Date.now(), waitForLimits(Date.now())) / 1000)) : 0,
      sent_last_hour: sentAt.filter((t) => t > Date.now() - 3600000).length,
      max_per_hour: MAX_PER_HOUR,
      delay_seconds: [MIN_DELAY / 1000, MAX_DELAY / 1000],
    },
  })
})

app.post('/send', (req, res) => {
  const to = String(req.body?.to ?? '').replace(/\D/g, '')
  const message = String(req.body?.message ?? '').trim()
  const ref = req.body?.ref == null ? null : String(req.body.ref)
  if (to.length < 10 || to.length > 15 || !message) return res.status(422).json({ message: 'Falta el número o el mensaje.' })
  if (state.status !== 'connected') return res.status(409).json({ message: 'WhatsApp no está vinculado.' })

  const existing = ref ? queue.findIndex((item) => item.ref === ref) : -1
  if (existing >= 0) return res.status(202).json({ queued: true, position: existing + 1 })

  let image = null
  if (req.body?.image) {
    try { image = storeImage(req.body.image) } catch (e) { console.warn('No se pudo guardar la foto:', e.message) }
  }

  queue.push({ ref, to, message: message.slice(0, 4000), image, tries: 0, added_at: Date.now() })
  saveQueue()
  res.status(202).json({ queued: true, position: queue.length })
})

app.post('/logout', async (req, res) => {
  generation++ // que el cierre del socket no dispare la reconexión automática
  try { if (state.status === 'connected') await sock?.logout() } catch (e) { console.warn('logout:', e.message) }
  closeSocket()
  wipeAuth()
  setStatus('disconnected', { qr: null, me: null })
  scheduleStart(1000)
  res.json({ ok: true })
})

// Al detener el contenedor: cerrar el socket limpio (la cola ya está en disco).
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    console.log(`${signal}: cerrando.`)
    closeSocket()
    setTimeout(() => process.exit(0), 500)
  })
}

app.listen(PORT, () => console.log(`Servicio de WhatsApp en el puerto ${PORT}. Pausa entre mensajes: ${MIN_DELAY / 1000}–${MAX_DELAY / 1000} s, máximo ${MAX_PER_HOUR}/hora y ${MAX_PER_DAY}/día.`))
scheduleStart(0)
worker()
