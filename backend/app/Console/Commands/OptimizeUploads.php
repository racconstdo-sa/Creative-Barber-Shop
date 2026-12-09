<?php

namespace App\Console\Commands;

use App\Services\ImageOptimizer;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;

/**
 * Achica las fotos que se subieron antes de la optimización. Cada archivo queda en el mismo
 * lugar y con el mismo formato (así no cambia ninguna URL guardada), más chico y sin
 * metadatos. Solo se reemplaza si el resultado pesa menos.
 */
class OptimizeUploads extends Command
{
    protected $signature = 'app:optimize-uploads {--dry-run : Solo calcular cuánto se ahorraría}';

    protected $description = 'Achica en su lugar las imágenes ya subidas (mismo nombre y formato)';

    private const FORMATS = ['jpg' => ImageOptimizer::FORMAT_JPEG, 'jpeg' => ImageOptimizer::FORMAT_JPEG, 'webp' => ImageOptimizer::FORMAT_WEBP];

    public function handle(ImageOptimizer $optimizer): int
    {
        if (! ImageOptimizer::available()) {
            $this->error('Falta la extensión GD con soporte WebP/JPEG en el servidor.');

            return self::FAILURE;
        }
        $disk = Storage::disk('public');
        $dry = (bool) $this->option('dry-run');
        $count = 0;
        $before = 0;
        $after = 0;

        foreach ($disk->files('uploads') as $path) {
            // PNG se deja: pasarlo a otro formato cambiaría la URL.
            $format = self::FORMATS[strtolower(pathinfo($path, PATHINFO_EXTENSION))] ?? null;
            if (! $format) {
                continue;
            }
            $bytes = $disk->get($path);
            $result = $optimizer->optimize($bytes, $format);
            if (! $result || strlen($result[0]) >= strlen($bytes) * 0.9) {
                continue; // no vale la pena: ya estaba liviana
            }
            $count++;
            $before += strlen($bytes);
            $after += strlen($result[0]);
            if (! $dry) {
                $disk->put($path, $result[0]);
            }
        }

        $saved = number_format(($before - $after) / 1048576, 2);
        $this->info(($dry ? 'Se achicarían ' : 'Se achicaron ')."{$count} imagen(es): {$saved} MB menos.");

        return self::SUCCESS;
    }
}
