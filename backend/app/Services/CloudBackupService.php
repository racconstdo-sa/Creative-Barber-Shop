<?php

namespace App\Services;

use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use League\Flysystem\FileAttributes;
use League\Flysystem\StorageAttributes;
use RuntimeException;

/**
 * Copias en Cloudflare R2 (o cualquier S3).
 *
 *   diarios/      la copia de cada noche                        se borra a los 7 días
 *   semanales/    una por semana (copia dentro de R2, sin subir) se borra a los 30 días
 *   mensuales/    una por mes                                    se borra a los 32 días
 *   conservadas/  las que se guardan a mano                      no vence
 *   archivos/     espejo de storage/app/public y /private        cada archivo se sube una vez
 *   papelera/     archivos que se borraron del sitio             se borran a los 32 días
 *
 * Para no gastar de más: la base se sube una sola vez por noche y los niveles semanal y
 * mensual se arman copiando dentro del bucket; las fotos se suben solo si son nuevas.
 */
class CloudBackupService
{
    public const TIERS = ['diarios', 'semanales', 'mensuales'];

    public const KEPT = 'conservadas';

    private const FILES = 'archivos';

    private const TRASH = 'papelera';

    /** Carpetas de storage/app que se copian (fotos del panel y comprobantes de compras). */
    private const SOURCES = ['public', 'private'];

    public function enabled(): bool
    {
        return (bool) config('backup.cloud.enabled');
    }

    public function disk(): Filesystem
    {
        if (! $this->enabled()) {
            throw new RuntimeException('Las copias en la nube no están configuradas (faltan las variables BACKUP_R2_*).');
        }

        return Storage::disk((string) config('backup.cloud.disk'));
    }

    /**
     * Sube la copia de la base a diarios/ y, si hace falta, la copia a semanales/ y mensuales/.
     *
     * @return list<string> rutas creadas en el bucket
     */
    public function pushDatabase(string $localFile): array
    {
        $name = basename($localFile);
        $disk = $this->disk();

        $stream = fopen($localFile, 'rb');
        try {
            $disk->writeStream("diarios/{$name}", $stream);
        } finally {
            if (is_resource($stream)) {
                fclose($stream);
            }
        }
        $created = ["diarios/{$name}"];

        $taken = $this->timestamp($name) ?? Carbon::now();

        // Semanal: si la última tiene 7 días o más (o no hay). Si una noche falla, la
        // siguiente la reemplaza, en vez de quedarse esa semana sin copia.
        $lastWeekly = $this->latest('semanales');
        if (! $lastWeekly || $lastWeekly->copy()->addDays(7)->startOfDay()->lte($taken)) {
            $disk->copy("diarios/{$name}", "semanales/{$name}");
            $created[] = "semanales/{$name}";
        }

        $lastMonthly = $this->latest('mensuales');
        if (! $lastMonthly || $lastMonthly->format('Y-m') !== $taken->format('Y-m')) {
            $disk->copy("diarios/{$name}", "mensuales/{$name}");
            $created[] = "mensuales/{$name}";
        }

        return $created;
    }

    /**
     * Deja archivos/ igual a storage/app/{public,private}: sube lo nuevo o cambiado y manda
     * a papelera/ lo que ya no existe en el servidor.
     *
     * @return array{uploaded: int, trashed: int}
     */
    public function syncFiles(): array
    {
        $disk = $this->disk();
        $remote = [];
        foreach ($this->listing(self::FILES) as $file) {
            $remote[$file->path()] = $file->fileSize();
        }

        $uploaded = 0;
        foreach (self::SOURCES as $source) {
            $root = storage_path("app/{$source}");
            foreach ($this->localFiles($root) as $relative => $size) {
                $key = self::FILES."/{$source}/{$relative}";
                if (($remote[$key] ?? null) !== $size) {
                    $stream = fopen("{$root}/{$relative}", 'rb');
                    try {
                        $disk->writeStream($key, $stream);
                    } finally {
                        if (is_resource($stream)) {
                            fclose($stream);
                        }
                    }
                    $uploaded++;
                }
                unset($remote[$key]);
            }
        }

        // Lo que quedó en $remote ya no está en el servidor: a la papelera, por si una copia
        // vieja de la base todavía lo nombra.
        foreach (array_keys($remote) as $key) {
            $disk->move($key, self::TRASH.'/'.substr($key, strlen(self::FILES) + 1));
        }

        return ['uploaded' => $uploaded, 'trashed' => count($remote)];
    }

    /**
     * Borra lo vencido de cada nivel. Nunca borra la copia más nueva de un nivel, así si las
     * copias dejan de correr no se queda sin nada.
     *
     * @return list<string> rutas borradas
     */
    public function prune(): array
    {
        $disk = $this->disk();
        $now = Carbon::now();
        $deleted = [];

        foreach ((array) config('backup.cloud.retention') as $tier => $days) {
            $days = (int) $days;
            if ($days < 1) {
                continue;
            }
            $files = $this->backups($tier);
            array_shift($files); // la más nueva se queda siempre
            foreach ($files as $file) {
                if ($file['taken']->copy()->addDays($days)->lte($now)) {
                    $disk->delete($file['path']);
                    $deleted[] = $file['path'];
                }
            }
        }

        $trashLimit = $now->copy()->subDays((int) (config('backup.cloud.retention.mensuales') ?: 32))->getTimestamp();
        foreach ($this->listing(self::TRASH) as $file) {
            if (($file->lastModified() ?? PHP_INT_MAX) < $trashLimit) {
                $disk->delete($file->path());
                $deleted[] = $file->path();
            }
        }

        return $deleted;
    }

    /**
     * Copias de la base en un nivel (o en todos), más nuevas primero.
     *
     * @return list<array{path: string, tier: string, name: string, size: int, taken: Carbon}>
     */
    public function backups(?string $tier = null): array
    {
        $rows = [];
        foreach ($tier ? [$tier] : [...self::TIERS, self::KEPT] as $folder) {
            foreach ($this->listing($folder) as $file) {
                $name = basename($file->path());
                $taken = $this->timestamp($name);
                if (! $taken) {
                    continue;
                }
                $rows[] = [
                    'path' => $file->path(),
                    'tier' => $folder,
                    'name' => $name,
                    'size' => (int) $file->fileSize(),
                    'taken' => $taken,
                ];
            }
        }
        usort($rows, fn ($a, $b) => [$b['taken'], $a['tier']] <=> [$a['taken'], $b['tier']]);

        return $rows;
    }

    /** Bytes usados en el bucket, por carpeta. @return array<string, int> */
    public function usage(): array
    {
        $usage = [];
        foreach ($this->listing('') as $file) {
            $folder = explode('/', $file->path(), 2)[0];
            $usage[$folder] = ($usage[$folder] ?? 0) + (int) $file->fileSize();
        }
        ksort($usage);

        return $usage;
    }

    /** Copia una copia a conservadas/ (no vence). Acepta el nombre o la ruta. */
    public function keep(string $nameOrPath): string
    {
        $source = $this->find($nameOrPath);
        $target = self::KEPT.'/'.basename($source);
        if ($source !== $target) {
            $this->disk()->copy($source, $target);
        }

        return $target;
    }

    /** Borra una copia del bucket. Acepta el nombre (si está en un solo lugar) o la ruta. */
    public function delete(string $nameOrPath): string
    {
        $path = $this->find($nameOrPath);
        $this->disk()->delete($path);

        return $path;
    }

    /** Baja una copia de la base a $directory y devuelve la ruta local. */
    public function download(string $nameOrPath, string $directory): string
    {
        $path = $this->find($nameOrPath);
        $target = rtrim($directory, '/').'/'.basename($path);

        $in = $this->disk()->readStream($path);
        $out = fopen($target, 'wb');
        try {
            stream_copy_to_stream($in, $out);
        } finally {
            fclose($out);
            if (is_resource($in)) {
                fclose($in);
            }
        }

        return $target;
    }

    /**
     * Baja archivos/ a storage/app (para montar un servidor nuevo). No pisa lo que ya existe.
     *
     * @return int archivos bajados
     */
    public function pullFiles(): int
    {
        $count = 0;
        foreach ($this->listing(self::FILES) as $file) {
            $relative = substr($file->path(), strlen(self::FILES) + 1);
            [$source] = explode('/', $relative, 2);
            if (! in_array($source, self::SOURCES, true) || str_contains($relative, '..')) {
                continue;
            }
            $target = storage_path("app/{$relative}");
            if (is_file($target) && filesize($target) === $file->fileSize()) {
                continue;
            }
            if (! is_dir(dirname($target))) {
                mkdir(dirname($target), 0755, true);
            }
            $in = $this->disk()->readStream($file->path());
            $out = fopen($target, 'wb');
            try {
                stream_copy_to_stream($in, $out);
            } finally {
                fclose($out);
                if (is_resource($in)) {
                    fclose($in);
                }
            }
            $count++;
        }

        return $count;
    }

    /** Ruta exacta en el bucket de una copia de la base, a partir del nombre o la ruta. */
    public function find(string $nameOrPath): string
    {
        $nameOrPath = trim($nameOrPath, '/');
        if (str_contains($nameOrPath, '/')) {
            [$folder] = explode('/', $nameOrPath, 2);
            if (! in_array($folder, [...self::TIERS, self::KEPT], true) || str_contains($nameOrPath, '..')) {
                throw new RuntimeException("Solo se pueden usar copias de diarios/, semanales/, mensuales/ o conservadas/: {$nameOrPath}");
            }
            if (! $this->disk()->exists($nameOrPath)) {
                throw new RuntimeException("No existe {$nameOrPath} en la nube.");
            }

            return $nameOrPath;
        }

        $matches = array_values(array_filter($this->backups(), fn ($b) => $b['name'] === $nameOrPath));
        if (! $matches) {
            throw new RuntimeException("No encontré {$nameOrPath} en la nube. Mirá las copias con: php artisan app:backup-cloud");
        }
        if (count($matches) > 1) {
            // Es la misma copia en varios niveles: para bajarla da igual cuál; para borrar
            // o conservar se pide la ruta exacta.
            $paths = implode(', ', array_column($matches, 'path'));
            throw new RuntimeException("{$nameOrPath} está en varios niveles ({$paths}). Indicá la ruta completa.");
        }

        return $matches[0]['path'];
    }

    /** Ruta de la copia más reciente entre todos los niveles, o null. */
    public function newest(): ?string
    {
        return $this->backups()[0]['path'] ?? null;
    }

    private function latest(string $tier): ?Carbon
    {
        return $this->backups($tier)[0]['taken'] ?? null;
    }

    /** Fecha de la copia según el nombre (db-<base>-AAAAMMDD-HHMMSS.sql.gz). */
    private function timestamp(string $name): ?Carbon
    {
        if (! preg_match('/^db-.+-(\d{8}-\d{6})\.sql(\.gz)?$/', $name, $m)) {
            return null;
        }

        return Carbon::createFromFormat('Ymd-His', $m[1]) ?: null;
    }

    /** @return list<FileAttributes> */
    private function listing(string $folder): array
    {
        // Una sola consulta (ListObjects) por carpeta: el tamaño y la fecha vienen en la lista.
        return $this->disk()->getDriver()
            ->listContents($folder, true)
            ->filter(fn (StorageAttributes $item) => $item->isFile())
            ->toArray();
    }

    /** @return array<string, int> ruta relativa => tamaño */
    private function localFiles(string $root): array
    {
        if (! is_dir($root)) {
            return [];
        }

        $files = [];
        $iterator = new \RecursiveIteratorIterator(
            new \RecursiveDirectoryIterator($root, \FilesystemIterator::SKIP_DOTS)
        );
        foreach ($iterator as $file) {
            /** @var \SplFileInfo $file */
            if ($file->isFile() && ! str_starts_with($file->getFilename(), '.')) {
                $files[substr($file->getPathname(), strlen($root) + 1)] = $file->getSize();
            }
        }

        return $files;
    }
}
