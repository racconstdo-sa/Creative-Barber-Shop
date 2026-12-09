<?php

namespace App\Services;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

/**
 * Guarda imágenes subidas ocupando lo menos posible:
 *  - lado mayor de hasta config('uploads.max_side') px;
 *  - WebP (o JPEG para lo que se comparte fuera del sitio: portada de WhatsApp, vista previa
 *    de enlaces), con calidad config('uploads.quality');
 *  - sin metadatos (EXIF con ubicación GPS, modelo del teléfono…), con la orientación ya aplicada;
 *  - nombre = hash del contenido: la misma imagen subida dos veces se guarda una sola vez.
 *
 * Si el servidor no tiene GD o no puede leer la imagen, se guarda el archivo tal cual (con el
 * mismo criterio de nombre), así una subida nunca falla por la optimización.
 */
class ImageOptimizer
{
    public const FORMAT_WEBP = 'webp';
    public const FORMAT_JPEG = 'jpeg';

    /**
     * created = false si ya existía un archivo idéntico (se reutiliza: no hay que borrarlo
     * si la operación falla, porque otro registro lo usa).
     *
     * @return array{path: string, bytes: int, original_bytes: int, optimized: bool, created: bool}
     */
    public function store(UploadedFile $file, string $directory, string $disk = 'public', string $format = self::FORMAT_WEBP, ?int $maxSide = null): array
    {
        $original = (string) file_get_contents($file->getRealPath());
        // Solo imágenes: un PDF u otro archivo se guarda tal cual.
        $optimized = str_starts_with((string) $file->getMimeType(), 'image/') ? $this->optimize($original, $format, $maxSide) : null;

        [$bytes, $extension] = $optimized ?? [$original, $this->extensionFor($file)];
        $path = trim($directory, '/').'/'.hash('sha256', $bytes).'.'.$extension;

        $storage = Storage::disk($disk);
        $created = ! $storage->exists($path);
        if ($created) {
            $storage->put($path, $bytes);
        }

        return ['path' => $path, 'bytes' => strlen($bytes), 'original_bytes' => strlen($original), 'optimized' => $optimized !== null, 'created' => $created];
    }

    /**
     * Achica y reconvierte una imagen en memoria. Null si no se puede (sin GD, formato raro).
     *
     * @return array{0: string, 1: string}|null [bytes, extensión]
     */
    public function optimize(string $bytes, string $format = self::FORMAT_WEBP, ?int $maxSide = null): ?array
    {
        if (! self::available($format)) {
            return null;
        }
        $image = @imagecreatefromstring($bytes);
        if ($image === false) {
            return null;
        }

        try {
            $image = $this->applyOrientation($image, $bytes);
            $image = $this->resize($image, $maxSide ?? max(1, (int) config('uploads.max_side', 1920)));
            $quality = max(1, min(100, (int) config('uploads.quality', 82)));

            ob_start();
            if ($format === self::FORMAT_JPEG) {
                // JPEG no tiene transparencia: lo transparente queda blanco, no negro.
                $flat = imagecreatetruecolor(imagesx($image), imagesy($image));
                imagefill($flat, 0, 0, imagecolorallocate($flat, 255, 255, 255));
                imagecopy($flat, $image, 0, 0, 0, 0, imagesx($image), imagesy($image));
                imageinterlace($flat, true); // JPEG progresivo: se ve antes en conexiones lentas
                imagejpeg($flat, null, $quality);
                imagedestroy($flat);
            } else {
                imagepalettetotruecolor($image);
                imagealphablending($image, false);
                imagesavealpha($image, true);
                imagewebp($image, null, $quality);
            }
            $out = (string) ob_get_clean();
        } finally {
            imagedestroy($image);
        }

        return $out === '' ? null : [$out, $format === self::FORMAT_JPEG ? 'jpg' : 'webp'];
    }

    public static function available(string $format = self::FORMAT_WEBP): bool
    {
        return function_exists('imagecreatefromstring')
            && ($format === self::FORMAT_JPEG ? function_exists('imagejpeg') : function_exists('imagewebp'));
    }

    private function resize(\GdImage $image, int $maxSide): \GdImage
    {
        $width = imagesx($image);
        $height = imagesy($image);
        $scale = $maxSide / max($width, $height);
        if ($scale >= 1) {
            return $image;
        }
        $resized = imagescale($image, max(1, (int) round($width * $scale)), max(1, (int) round($height * $scale)), IMG_BICUBIC);
        if ($resized === false) {
            return $image;
        }
        imagedestroy($image);

        return $resized;
    }

    /** Las fotos de celular vienen "acostadas" con una marca EXIF de rotación: se aplica. */
    private function applyOrientation(\GdImage $image, string $bytes): \GdImage
    {
        if (! function_exists('exif_read_data') || ! str_starts_with($bytes, "\xFF\xD8")) {
            return $image;
        }
        $exif = @exif_read_data('data://image/jpeg;base64,'.base64_encode($bytes));
        $angle = match ((int) ($exif['Orientation'] ?? 1)) {
            3 => 180,
            6 => -90,
            8 => 90,
            default => 0,
        };
        if ($angle === 0) {
            return $image;
        }
        $rotated = imagerotate($image, $angle, 0);
        if ($rotated === false) {
            return $image;
        }
        imagedestroy($image);

        return $rotated;
    }

    private function extensionFor(UploadedFile $file): string
    {
        $extension = strtolower($file->guessExtension() ?: $file->getClientOriginalExtension() ?: 'bin');

        return $extension === 'jpeg' ? 'jpg' : $extension;
    }
}
