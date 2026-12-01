<?php

namespace App\Console\Commands;

use App\Services\BackupService;
use Illuminate\Console\Command;

/**
 *   php artisan app:backup                 base + fotos, y borra las de más de BACKUP_KEEP_DAYS
 *   php artisan app:backup --no-uploads    solo la base
 *   php artisan app:backup --list          muestra las copias guardadas
 */
class Backup extends Command
{
    protected $signature = 'app:backup
        {--no-uploads : No incluir las fotos subidas}
        {--keep= : Días a conservar (por defecto BACKUP_KEEP_DAYS)}
        {--list : Solo listar las copias existentes}';

    protected $description = 'Copia de seguridad de la base de datos y de las fotos subidas.';

    public function handle(BackupService $backups): int
    {
        if ($this->option('list')) {
            $rows = $backups->list();
            if (! $rows) {
                $this->info('Todavía no hay copias en '.$backups->directory());

                return self::SUCCESS;
            }
            $this->table(['Archivo', 'Tamaño', 'Fecha'], array_map(fn ($r) => [
                $r['name'], number_format($r['size'] / 1024, 1).' KB', $r['modified'],
            ], $rows));

            return self::SUCCESS;
        }

        try {
            $db = $backups->dumpDatabase();
            $this->info('Base: '.$db.' ('.number_format(filesize($db) / 1024, 1).' KB)');

            if (! $this->option('no-uploads') && config('backup.include_uploads')) {
                $uploads = $backups->archiveUploads();
                $this->info($uploads ? 'Fotos: '.$uploads : 'Fotos: no hay fotos subidas.');
            }
        } catch (\Throwable $e) {
            $this->error($e->getMessage());
            report($e);

            return self::FAILURE;
        }

        $keep = (int) ($this->option('keep') ?? config('backup.keep_days'));
        $deleted = $backups->prune($keep);
        if ($deleted) {
            $this->line('Borradas por antigüedad (> '.$keep.' días): '.implode(', ', $deleted));
        }

        return self::SUCCESS;
    }
}
