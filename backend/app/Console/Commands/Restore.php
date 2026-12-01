<?php

namespace App\Console\Commands;

use App\Services\BackupService;
use Illuminate\Console\Command;

/**
 *   php artisan app:restore db-casanueve-20261125-030000.sql.gz
 *
 * Reemplaza TODOS los datos actuales por los de la copia. Antes de restaurar
 * hace una copia de lo que hay ahora, por si hay que volver atrás.
 */
class Restore extends Command
{
    protected $signature = 'app:restore {file : Nombre del archivo en la carpeta de copias, o ruta completa} {--force : No pedir confirmación}';

    protected $description = 'Restaura la base de datos desde una copia (reemplaza los datos actuales).';

    public function handle(BackupService $backups): int
    {
        $file = (string) $this->argument('file');
        if (! is_file($file)) {
            $file = $backups->directory().'/'.basename($file);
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
}
