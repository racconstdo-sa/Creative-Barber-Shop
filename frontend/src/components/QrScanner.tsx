import { useCallback, useEffect, useRef, useState } from 'react'
import { CameraIcon, XMarkIcon } from '@heroicons/react/24/outline'

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
type DetectorConstructor = {
  new (options: { formats: string[] }): Detector
  getSupportedFormats?: () => Promise<string[]>
}

/** Lector de QR: el nativo del navegador si lo tiene (Chrome Android), si no jsQR (iPhone, Firefox, PC). */
type Reader = (video: HTMLVideoElement) => Promise<string | null>

/** Cada cuánto se intenta leer un cuadro (ms). Con jsQR no hace falta leer los 60 cuadros por segundo. */
const SCAN_INTERVAL = 150
/** Ancho máximo del cuadro que se analiza con jsQR: alcanza para leer un QR y es mucho más rápido. */
const MAX_FRAME_WIDTH = 640

async function nativeReader(): Promise<Reader | null> {
  const Ctor = (window as unknown as { BarcodeDetector?: DetectorConstructor }).BarcodeDetector
  if (!Ctor) return null
  try {
    const formats = (await Ctor.getSupportedFormats?.()) ?? ['qr_code']
    if (!formats.includes('qr_code')) return null
    const detector = new Ctor({ formats: ['qr_code'] })
    return async (video) => (await detector.detect(video))[0]?.rawValue ?? null
  } catch {
    return null
  }
}

async function jsQrReader(): Promise<Reader> {
  const { default: jsQR } = await import('jsqr')
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })

  return async (video) => {
    if (!context || !video.videoWidth || !video.videoHeight) return null
    const scale = Math.min(1, MAX_FRAME_WIDTH / video.videoWidth)
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    const frame = context.getImageData(0, 0, canvas.width, canvas.height)
    return jsQR(frame.data, frame.width, frame.height, { inversionAttempts: 'attemptBoth' })?.data ?? null
  }
}

export function QrScanner({ onDetect, label = 'Escanear QR' }: { onDetect: (value: string) => void; label?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<number | null>(null)
  const activeRef = useRef(false)
  const [active, setActive] = useState(false)
  const [starting, setStarting] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const stop = useCallback(() => {
    activeRef.current = false
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = null
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setActive(false)
    setStarting(false)
  }, [])

  const start = useCallback(async () => {
    setMessage(null)

    // Los navegadores solo dan la cámara en https (o en localhost).
    if (!window.isSecureContext) {
      setMessage('La cámara solo se puede usar si el sitio abre con https. Escribí el código abajo, porfa.')
      return
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setMessage('No encontramos cámara en este dispositivo. Escribí el código abajo, porfa.')
      return
    }

    setStarting(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      // Se guarda enseguida: si algo falla después, stop() apaga la cámara igual.
      streamRef.current = stream
      const read = (await nativeReader()) ?? (await jsQrReader())

      const video = videoRef.current
      if (!video) {
        stop()
        return
      }

      video.srcObject = stream
      await video.play()
      activeRef.current = true
      setActive(true)
      setStarting(false)

      const scan = async () => {
        if (!activeRef.current) return
        try {
          const value = (await read(video))?.trim()
          if (value) {
            stop()
            onDetect(value.toUpperCase())
            return
          }
        } catch {
          // Un cuadro ilegible no es un error: seguimos intentando.
        }
        if (activeRef.current) timerRef.current = window.setTimeout(() => void scan(), SCAN_INTERVAL)
      }

      void scan()
    } catch (cause) {
      const denied = cause instanceof DOMException && (cause.name === 'NotAllowedError' || cause.name === 'SecurityError')
      setMessage(
        denied
          ? 'No diste permiso para usar la cámara. Habilitalo en los ajustes del navegador o escribí el código abajo.'
          : 'No pudimos abrir la cámara. Escribí el código abajo, porfa.',
      )
      stop()
    }
  }, [onDetect, stop])

  // Al salir de la pantalla se apaga la cámara.
  useEffect(() => stop, [stop])

  return (
    <div className="mt-3">
      {!active && (
        <button
          type="button"
          onClick={() => void start()}
          disabled={starting}
          className="flex w-full items-center justify-center gap-2 border border-bone/20 px-3 py-2.5 font-mono text-[10px] uppercase tracking-[0.14em] text-bone/60 transition-colors hover:border-brass hover:text-brass disabled:opacity-50"
        >
          <CameraIcon className="h-4 w-4" />
          {starting ? 'Abriendo cámara…' : label}
        </button>
      )}

      {/* El video está siempre montado (oculto si no se escanea) para poder conectarle la cámara al abrirla. */}
      <div className={active ? 'relative overflow-hidden border border-brass/50' : 'hidden'}>
        <video ref={videoRef} className="block aspect-video w-full object-cover" muted playsInline />
        <button type="button" onClick={stop} aria-label="Cerrar cámara" className="absolute right-2 top-2 bg-ink/80 p-1.5 text-bone">
          <XMarkIcon className="h-4 w-4" />
        </button>
        <p className="absolute bottom-0 left-0 right-0 bg-ink/75 px-3 py-2 text-center font-mono text-[9px] uppercase tracking-[0.14em] text-brass">
          Apuntá al QR del cliente
        </p>
      </div>

      {message && <p className="mt-2 text-[11px] leading-relaxed text-bone/45">{message}</p>}
    </div>
  )
}
