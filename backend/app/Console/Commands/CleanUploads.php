<?php

namespace App\Console\Commands;

use App\Services\UploadReferences;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;

/**
 * Borra las fotos subidas que ya nadie usa: las que se reemplazaron (nueva foto de un
 * producto, otra portada) o cuyo registro se borró. Solo las que tienen más de
 * config('uploads.orphan_grace_hours') horas, por si una está en un formulario sin guardar.
 */
class CleanUploads extends Command
{
    protected $signature = 'app:clean-uploads {--dry-run : Solo mostrar lo que se borraría}';

    protected $description = 'Borra las imágenes subidas que ya no usa ningún registro';

    public function handle(UploadReferences $references): int
    {
        $disk = Storage::disk('public');
        $used = $references->used();
        $limit = now()->subHours(max(1, (int) config('uploads.orphan_grace_hours', 48)))->getTimestamp();
        $dry = (bool) $this->option('dry-run');

        $count = 0;
        $bytes = 0;
        foreach ($disk->files('uploads') as $path) {
            $file = basename($path);
            if (isset($used[$file]) || str_starts_with($file, '.') || $disk->lastModified($path) > $limit) {
                continue;
            }
            $count++;
            $bytes += $disk->size($path);
            if ($dry) {
                $this->line("  {$path}");
            } else {
                $disk->delete($path);
            }
        }

        $size = number_format($bytes / 1048576, 2);
        $this->info($dry
            ? "Se borrarían {$count} imagen(es) sin uso ({$size} MB)."
            : "Se borraron {$count} imagen(es) sin uso ({$size} MB liberados).");

        return self::SUCCESS;
    }
}
