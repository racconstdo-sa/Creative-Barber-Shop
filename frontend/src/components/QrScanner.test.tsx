import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QrScanner } from './QrScanner'

const jsQR = vi.fn()
vi.mock('jsqr', () => ({ default: (...args: unknown[]) => jsQR(...args) }))

let track: { stop: ReturnType<typeof vi.fn> }

function setSecure(value: boolean) {
  Object.defineProperty(window, 'isSecureContext', { configurable: true, value })
}

beforeEach(() => {
  setSecure(true)
  track = { stop: vi.fn() }
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [track] }) },
  })
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', { configurable: true, get: () => 1280 })
  Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', { configurable: true, get: () => 720 })
})

afterEach(() => {
  delete (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector
  jsQR.mockReset()
  vi.restoreAllMocks()
})

describe('QrScanner', () => {
  it('con el detector del navegador (Chrome Android) lee el QR y apaga la cámara', async () => {
    const detect = vi.fn().mockResolvedValueOnce([]).mockResolvedValue([{ rawValue: ' cb-t2y5ma ' }])
    ;(window as unknown as { BarcodeDetector: unknown }).BarcodeDetector = Object.assign(
      class {
        detect = detect
      },
      { getSupportedFormats: async () => ['qr_code'] },
    )
    const onDetect = vi.fn()

    render(<QrScanner onDetect={onDetect} />)
    fireEvent.click(screen.getByRole('button', { name: /escanear qr/i }))

    await waitFor(() => expect(onDetect).toHaveBeenCalledWith('CB-T2Y5MA'))
    expect(detect).toHaveBeenCalledTimes(2)
    expect(track.stop).toHaveBeenCalled()
    expect(jsQR).not.toHaveBeenCalled()
  })

  it('sin detector del navegador (iPhone, Firefox, PC) lee con jsQR', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    } as never)
    jsQR.mockReturnValue({ data: 'cn-r-abc12' })
    const onDetect = vi.fn()

    render(<QrScanner onDetect={onDetect} />)
    fireEvent.click(screen.getByRole('button', { name: /escanear qr/i }))

    await waitFor(() => expect(onDetect).toHaveBeenCalledWith('CN-R-ABC12'))
    // El cuadro se achica a 640 px de ancho antes de analizarlo.
    expect(jsQR.mock.calls[0][1]).toBe(640)
    expect(jsQR.mock.calls[0][2]).toBe(360)
    expect(track.stop).toHaveBeenCalled()
  })

  it('sin https avisa en vez de intentar abrir la cámara', async () => {
    setSecure(false)
    render(<QrScanner onDetect={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /escanear qr/i }))

    expect(await screen.findByText(/solo se puede usar si el sitio abre con https/i)).toBeInTheDocument()
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled()
  })

  it('si el usuario no da permiso lo explica', async () => {
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValue(new DOMException('no', 'NotAllowedError'))
    render(<QrScanner onDetect={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /escanear qr/i }))

    expect(await screen.findByText(/no diste permiso para usar la cámara/i)).toBeInTheDocument()
  })
})
