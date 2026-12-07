<?php

namespace App\Services;

use Illuminate\Support\Carbon;
use RuntimeException;
use Symfony\Component\Process\Process;

/**
 * Copias de seguridad de la base MySQL (mysqldump comprimido) y de las fotos
 * subidas. Las credenciales se pasan en un archivo temporal, nunca en la línea
 * de comandos, para que no aparezcan en la lista de procesos.
 */
class BackupService
{
    public function directory(): string
    {
        $dir = rtrim((string) config('backup.path'), '/');
        if (! is_dir($dir) && ! mkdir($dir, 0750, true) && ! is_dir($dir)) {
            throw new RuntimeException("No se pudo crear la carpeta de copias: {$dir}");
        }

        return $dir;
    }

    /** @return array{driver: string, host: string, port: string, database: string, username: string, password: string} */
    private function connection(): array
    {
        $name = (string) config('database.default');
        $config = (array) config("database.connections.{$name}");
        $driver = (string) ($config['driver'] ?? '');

        if (! in_array($driver, ['mysql', 'mariadb'], true)) {
            throw new RuntimeException("Las copias funcionan con MySQL/MariaDB; la conexión actual es \"{$driver}\".");
        }

        return [
            'driver' => $driver,
            'host' => (string) ($config['host'] ?? '127.0.0.1'),
            'port' => (string) ($config['port'] ?? '3306'),
            'database' => (string) ($config['database'] ?? ''),
            'username' => (string) ($config['username'] ?? ''),
            'password' => (string) ($config['password'] ?? ''),
        ];
    }

    private function credentialsFile(array $c): string
    {
        $file = tempnam(sys_get_temp_dir(), 'cbs-my');
        chmod($file, 0600);
        $lines = [
            '[client]',
            "host={$c['host']}",
            "port={$c['port']}",
            "user={$c['username']}",
            'password="'.addcslashes($c['password'], '"\\').'"',
        ];
        if (! config('backup.ssl_verify')) {
            $lines[] = 'skip-ssl-verify-server-cert';
        }
        file_put_contents($file, implode("\n", $lines)."\n");

        return $file;
    }

    /** Devuelve la ruta del .sql.gz creado. */
    public function dumpDatabase(): string
    {
        $c = $this->connection();
        $target = $this->directory().'/db-'.$c['database'].'-'.Carbon::now()->format('Ymd-His').'.sql.gz';
        $credentials = $this->credentialsFile($c);

        try {
            $dump = sprintf(
                'mysqldump --defaults-extra-file=%s --single-transaction --quick --routines --triggers --no-tablespaces --default-character-set=utf8mb4 %s | gzip -9 > %s',
                escapeshellarg($credentials),
                escapeshellarg($c['database']),
                escapeshellarg($target),
            );
            // pipefail: si mysqldump falla, que no quede un .gz vacío como si fuera válido.
            $process = new Process(['bash', '-o', 'pipefail', '-c', $dump]);
            $process->setTimeout(1800)->run();

            if (! $process->isSuccessful() || ! is_file($target) || filesize($target) < 100) {
                @unlink($target);
                throw new RuntimeException('mysqldump falló: '.trim($process->getErrorOutput() ?: $process->getOutput()));
            }
        } finally {
            @unlink($credentials);
        }

        return $target;
    }

    /**
     * Comprime storage/app/public (fotos subidas) y storage/app/private (comprobantes de
     * compras). Devuelve null si no hay nada.
     */
    public function archiveUploads(): ?string
    {
        $base = storage_path('app');
        $sources = array_values(array_filter(
            ['public', 'private'],
            fn ($dir) => is_dir("{$base}/{$dir}") && count(scandir("{$base}/{$dir}")) > 2,
        ));
        if (! $sources) {
            return null;
        }

        $target = $this->directory().'/uploads-'.Carbon::now()->format('Ymd-His').'.tar.gz';
        $process = new Process(['tar', '-czf', $target, '-C', $base, ...$sources]);
        $process->setTimeout(1800)->run();

        if (! $process->isSuccessful()) {
            @unlink($target);
            throw new RuntimeException('No se pudieron comprimir las fotos: '.trim($process->getErrorOutput()));
        }

        return $target;
    }

    public function restoreDatabase(string $file): void
    {
        if (! is_file($file)) {
            throw new RuntimeException("No existe el archivo {$file}.");
        }

        $c = $this->connection();
        $credentials = $this->credentialsFile($c);
        $reader = str_ends_with($file, '.gz') ? 'gunzip -c' : 'cat';

        try {
            $process = new Process(['bash', '-o', 'pipefail', '-c', sprintf(
                '%s %s | mysql --defaults-extra-file=%s --default-character-set=utf8mb4 %s',
                $reader,
                escapeshellarg($file),
                escapeshellarg($credentials),
                escapeshellarg($c['database']),
            )]);
            $process->setTimeout(3600)->run();

            if (! $process->isSuccessful()) {
                throw new RuntimeException('La restauración falló: '.trim($process->getErrorOutput()));
            }
        } finally {
            @unlink($credentials);
        }
    }

    /**
     * Borra copias (db-*.sql.gz, uploads-*.tar.gz) más viejas que $keepDays.
     *
     * @return list<string> archivos borrados
     */
    public function prune(int $keepDays): array
    {
        if ($keepDays < 1) {
            return [];
        }

        $limit = Carbon::now()->subDays($keepDays)->getTimestamp();
        $deleted = [];
        foreach (glob($this->directory().'/{db-*.sql.gz,uploads-*.tar.gz}', GLOB_BRACE) ?: [] as $file) {
            if (filemtime($file) < $limit && @unlink($file)) {
                $deleted[] = basename($file);
            }
        }

        return $deleted;
    }

    /** @return list<array{name: string, size: int, modified: string}> más nuevas primero */
    public function list(): array
    {
        $files = glob($this->directory().'/{db-*.sql.gz,uploads-*.tar.gz}', GLOB_BRACE) ?: [];
        usort($files, fn ($a, $b) => filemtime($b) <=> filemtime($a));

        return array_map(fn ($f) => [
            'name' => basename($f),
            'size' => (int) filesize($f),
            'modified' => Carbon::createFromTimestamp(filemtime($f), config('app.timezone'))->toDateTimeString(),
        ], $files);
    }
}
