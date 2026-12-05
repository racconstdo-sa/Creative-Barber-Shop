<?php

namespace App\Console\Commands;

use App\Services\BackupService;
use App\Services\CloudBackupService;
use Illuminate\Console\Command;
use RuntimeException;

/**
 *   php artisan app:backup                 base + fotos, y borra las de más de BACKUP_KEEP_DAYS
 *   php artisan app:backup --no-uploads    solo la base
 *   php artisan app:backup --no-cloud      no subir a Cloudflare R2 aunque esté configurado
 *   php artisan app:backup --list          muestra las copias guardadas en el servidor
 *
 * Si BACKUP_R2_* está configurado, además sube la base a R2 (diarios/semanales/mensuales),
 * sincroniza las fotos y borra lo vencido. Las copias de la nube: php artisan app:backup-cloud
 */
class Backup extends Command
{
    protected $signature = 'app:backup
        {--no-uploads : No incluir las fotos subidas}
        {--keep= : Días a conservar (por defecto BACKUP_KEEP_DAYS)}
        {--no-cloud : No subir a la nube aunque esté configurada}
        {--list : Solo listar las copias existentes}';

    protected $description = 'Copia de seguridad de la base de datos y de las fotos subidas.';

    public function handle(BackupService $backups, CloudBackupService $cloud): int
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

        if ($this->option('no-cloud') || ! $cloud->enabled()) {
            return self::SUCCESS;
        }

        return $this->pushToCloud($cloud, $db) ? self::SUCCESS : self::FAILURE;
    }

    private function pushToCloud(CloudBackupService $cloud, string $db): bool
    {
        try {
            $this->info('Nube: '.implode(', ', $cloud->pushDatabase($db)));

            if (! $this->option('no-uploads') && config('backup.cloud.files')) {
                $files = $cloud->syncFiles();
                $this->info("Nube, archivos: {$files['uploaded']} subidos, {$files['trashed']} a la papelera.");
            }

            $deleted = $cloud->prune();
            if ($deleted) {
                $this->line('Nube, vencidas: '.implode(', ', $deleted));
            }

            $this->warnIfLarge($cloud);
        } catch (\Throwable $e) {
            // La copia local ya quedó hecha; se avisa (ALERT_EMAIL) para revisar la nube.
            $this->error('La copia local está, pero falló la subida a la nube: '.$e->getMessage());
            report($e);

            return false;
        }

        return true;
    }

    private function warnIfLarge(CloudBackupService $cloud): void
    {
        $limit = (float) config('backup.cloud.warn_gb');
        $used = array_sum($cloud->usage()) / 1024 ** 3;
        if ($limit > 0 && $used >= $limit) {
            $message = sprintf('Las copias en la nube ocupan %.2f GB (aviso a partir de %s GB).', $used, $limit);
            $this->warn($message);
            report(new RuntimeException($message));
        }
    }
}
