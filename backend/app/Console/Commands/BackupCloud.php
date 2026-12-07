<?php

namespace App\Console\Commands;

use App\Services\BackupService;
use App\Services\CloudBackupService;
use Illuminate\Console\Command;

/**
 * Copias de la base en Cloudflare R2.
 *
 *   php artisan app:backup-cloud                       lista las copias y cuánto ocupa el bucket
 *   php artisan app:backup-cloud list semanales        solo un nivel
 *   php artisan app:backup-cloud keep <copia>          la copia a conservadas/ (no vence)
 *   php artisan app:backup-cloud delete <copia>        la borra de la nube
 *   php artisan app:backup-cloud download <copia>      la baja a la carpeta de copias del servidor
 *   php artisan app:backup-cloud pull-files            baja las fotos (servidor nuevo)
 *
 * <copia> es el nombre (db-…sql.gz) o la ruta (semanales/db-…sql.gz) cuando está en varios niveles.
 */
class BackupCloud extends Command
{
    protected $signature = 'app:backup-cloud
        {action=list : list, keep, delete, download o pull-files}
        {backup? : Nombre o ruta de la copia (para list: el nivel)}
        {--force : No pedir confirmación al borrar}';

    protected $description = 'Ver, conservar, borrar o bajar las copias guardadas en Cloudflare R2.';

    public function handle(CloudBackupService $cloud, BackupService $local): int
    {
        if (! $cloud->enabled()) {
            $this->error('Las copias en la nube no están configuradas: completá BACKUP_R2_* en el .env (ver README).');

            return self::FAILURE;
        }

        $action = (string) $this->argument('action');
        $backup = (string) $this->argument('backup');

        if ($action !== 'list' && $action !== 'pull-files' && $backup === '') {
            $this->error("Falta la copia. Ejemplo: php artisan app:backup-cloud {$action} db-barbershop-20261201-030000.sql.gz");

            return self::FAILURE;
        }

        try {
            return match ($action) {
                'list' => $this->list($cloud, $backup ?: null),
                'keep' => $this->done('Conservada en '.$cloud->keep($backup).' (no vence; borrala con delete cuando ya no haga falta).'),
                'delete' => $this->delete($cloud, $backup),
                'download' => $this->done('Bajada a '.$cloud->download($backup, $local->directory()).'. Restaurala con: php artisan app:restore <nombre>'),
                'pull-files' => $this->done('Archivos bajados: '.$cloud->pullFiles().'.'),
                default => $this->failWith("Acción desconocida: {$action}. Usá list, keep, delete, download o pull-files."),
            };
        } catch (\Throwable $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }
    }

    private function list(CloudBackupService $cloud, ?string $tier): int
    {
        if ($tier && ! in_array($tier, [...CloudBackupService::TIERS, CloudBackupService::KEPT], true)) {
            return $this->failWith("Nivel desconocido: {$tier}. Usá diarios, semanales, mensuales o conservadas.");
        }

        $rows = $cloud->backups($tier);
        if (! $rows) {
            $this->info('Todavía no hay copias de la base en la nube.');
        } else {
            $this->table(['Nivel', 'Copia', 'Tamaño', 'Fecha'], array_map(fn ($r) => [
                $r['tier'], $r['name'], $this->size($r['size']), $r['taken']->toDateTimeString(),
            ], $rows));
        }

        if (! $tier) {
            $usage = $cloud->usage();
            $this->line('Espacio usado: '.$this->size(array_sum($usage)).' ('.implode(', ', array_map(
                fn ($folder, $bytes) => "{$folder} ".$this->size($bytes),
                array_keys($usage),
                $usage,
            )).')');
        }

        return self::SUCCESS;
    }

    private function delete(CloudBackupService $cloud, string $backup): int
    {
        $path = $cloud->find($backup);
        if (! $this->option('force') && ! $this->confirm("¿Borrar {$path} de la nube? No se puede deshacer.", false)) {
            return $this->done('Cancelado.');
        }
        $cloud->delete($path);

        return $this->done("Borrada {$path}.");
    }

    private function done(string $message): int
    {
        $this->info($message);

        return self::SUCCESS;
    }

    private function failWith(string $message): int
    {
        $this->error($message);

        return self::FAILURE;
    }

    private function size(int $bytes): string
    {
        return $bytes >= 1024 ** 2
            ? number_format($bytes / 1024 ** 2, 1).' MB'
            : number_format($bytes / 1024, 1).' KB';
    }
}
