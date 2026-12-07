<?php

namespace App\Console\Commands;

use App\Services\BackupService;
use App\Services\CloudBackupService;
use Illuminate\Console\Command;

/**
 *   php artisan app:restore db-casanueve-20261125-030000.sql.gz
 *   php artisan app:restore semanales/db-casanueve-20261122-030000.sql.gz   (de la nube)
 *
 * Si la copia no está en el servidor y la nube está configurada, la baja de R2.
 *
 * Reemplaza TODOS los datos actuales por los de la copia. Antes de restaurar
 * hace una copia de lo que hay ahora, por si hay que volver atrás.
 */
class Restore extends Command
{
    protected $signature = 'app:restore {file : Nombre del archivo en la carpeta de copias, o ruta completa} {--force : No pedir confirmación}';

    protected $description = 'Restaura la base de datos desde una copia (reemplaza los datos actuales).';

    public function handle(BackupService $backups, CloudBackupService $cloud): int
    {
        $requested = (string) $this->argument('file');
        $file = $requested;
        if (! is_file($file)) {
            $file = $backups->directory().'/'.basename($file);
        }
        if (! is_file($file) && $cloud->enabled() && preg_match('/\.sql(\.gz)?$/', $requested)) {
            try {
                $file = $cloud->download($this->cloudPath($cloud, $requested), $backups->directory());
                $this->line('Bajada de la nube: '.basename($file));
            } catch (\Throwable $e) {
                $this->error($e->getMessage());

                return self::FAILURE;
            }
        }
        if (! is_file($file) || ! preg_match('/\.sql(\.gz)?$/', $file)) {
            $this->error('No encontré esa copia de la base. Mirá las disponibles con: php artisan app:backup --list');

            return self::FAILURE;
        }

        $this->warn('Esto reemplaza TODOS los datos actuales por los de '.basename($file).'.');
        if (! $this->option('force') && ! $this->confirm('¿Seguro?', false)) {
            $this->line('Cancelado.');

            return self::SUCCESS;
        }

        try {
            $safety = $backups->dumpDatabase();
            $this->line('Copia de lo que había antes: '.basename($safety));
            $backups->restoreDatabase($file);
        } catch (\Throwable $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }

        $this->info('Base restaurada desde '.basename($file).'.');

        return self::SUCCESS;
    }

    /** Para bajar da igual el nivel: si la misma copia está en varios, se toma cualquiera. */
    private function cloudPath(CloudBackupService $cloud, string $requested): string
    {
        if (str_contains($requested, '/')) {
            return $requested;
        }
        foreach ($cloud->backups() as $backup) {
            if ($backup['name'] === basename($requested)) {
                return $backup['path'];
            }
        }

        return $cloud->find($requested); // da el mensaje de "no encontré"
    }
}
