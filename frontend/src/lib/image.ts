/**
 * Achica las fotos antes de subirlas: lado mayor de hasta 1920 px y WebP. Una foto de
 * celular de 4 MB queda en unos 200–400 KB: se sube más rápido y con menos datos móviles.
 * El servidor igual la vuelve a optimizar (ImageOptimizer), así que si el navegador no
 * puede, se sube el original y no se pierde nada.
 *
 * format 'jpeg' es para lo que se comparte fuera del sitio (portada de WhatsApp, vista previa
 * de enlaces); maxSide más alto sirve para documentos con letra chica.
 */
const MAX_SIDE = 1920
const QUALITY = 0.82

export type CompressOptions = { format?: 'webp' | 'jpeg'; maxSide?: number }

export async function compressImage(file: File, options: CompressOptions = {}): Promise<File> {
  const format = options.format ?? 'webp'
  const maxSide = options.maxSide ?? MAX_SIDE
  const mime = `image/${format}`
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || typeof createImageBitmap !== 'function') {
    return file
  }

  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
    const width = Math.round(bitmap.width * scale)
    const height = Math.round(bitmap.height * scale)

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    if (format === 'jpeg') {
      // JPEG no tiene transparencia: el fondo queda blanco en vez de negro.
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, width, height)
    }
    ctx.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, QUALITY))
    // Safari viejo devuelve PNG en vez de WebP: en ese caso no conviene.
    if (!blob || blob.type !== mime || blob.size >= file.size) return file

    const name = file.name.replace(/\.[^.]+$/, '') + (format === 'jpeg' ? '.jpg' : '.webp')
    return new File([blob], name, { type: mime, lastModified: file.lastModified })
  } catch {
    return file
  }
}
