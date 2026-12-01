import { useCallback, useEffect, useRef, useState } from 'react'
import { CameraIcon, XMarkIcon } from '@heroicons/react/24/outline'

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
type DetectorConstructor = new (options: { formats: string[] }) => Detector

function getDetector(): DetectorConstructor | null {
  const candidate = (window as unknown as { BarcodeDetector?: DetectorConstructor }).BarcodeDetector
  return candidate ?? null
}

export function QrScanner({ onDetect, label = 'Escanear QR' }: { onDetect: (value: string) => void; label?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const frameRef = useRef<number | null>(null)
  const activeRef = useRef(false)
  const [active, setActive] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const stop = useCallback(() => {
    activeRef.current = false
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current)
    frameRef.current = null
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    setActive(false)
  }, [])

  const start = useCallback(async () => {
    const DetectorCtor = getDetector()

    if (!DetectorCtor) {
      setMessage('Tu navegador no escanea QR con la cámara. Escribí el código abajo, porfa.')
      return
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setMessage('No encontramos cámara. Escribí el código abajo, porfa.')
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      streamRef.current = stream
      setMessage(null)
      setActive(true)
      activeRef.current = true

      const video = videoRef.current
      if (!video) return
      video.srcObject = stream
      await video.play()

      const detector = new DetectorCtor({ formats: ['qr_code'] })

      const scan = async () => {
        if (!activeRef.current) return

        try {
          const results = await detector.detect(video)
          const value = results[0]?.rawValue?.trim()
          if (value) {
            onDetect(value.toUpperCase())
            stop()
            return
          }
        } catch {
          // Un frame ilegible no es un error: seguimos intentando.
        }

        frameRef.current = requestAnimationFrame(() => void scan())
      }

      frameRef.current = requestAnimationFrame(() => void scan())
    } catch {
      setMessage('No pudimos abrir la cámara. Revisá los permisos o escribí el código abajo.')
      stop()
    }
  }, [onDetect, stop])

  useEffect(() => stop, [stop])

  return (
    <div className="mt-3">
      {!active ? (
        <button
          type="button"
          onClick={() => void start()}
          className="flex w-full items-center justify-center gap-2 border border-bone/20 px-3 py-2.5 font-mono text-[10px] uppercase tracking-[0.14em] text-bone/60 transition-colors hover:border-brass hover:text-brass"
        >
          <CameraIcon className="h-4 w-4" />
          {label}
        </button>
      ) : (
        <div className="relative overflow-hidden border border-brass/50">
          <video ref={videoRef} className="block aspect-video w-full object-cover" muted playsInline />
          <button
            type="button"
            onClick={stop}
            aria-label="Cerrar cámara"
            className="absolute right-2 top-2 bg-ink/80 p-1.5 text-bone"
          >
            <XMarkIcon className="h-4 w-4" />
          </button>
          <p className="absolute bottom-0 left-0 right-0 bg-ink/75 px-3 py-2 text-center font-mono text-[9px] uppercase tracking-[0.14em] text-brass">
            Apuntá al QR del cliente
          </p>
        </div>
      )}

      {message && <p className="mt-2 text-[11px] leading-relaxed text-bone/45">{message}</p>}
    </div>
  )
}
