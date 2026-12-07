<?php

namespace Tests\Feature;

use App\Services\CloudBackupService;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class CloudBackupTest extends TestCase
{
    private string $storage;

    private Filesystem $bucket;

    private CloudBackupService $cloud;

    protected function setUp(): void
    {
        parent::setUp();
        $this->storage = sys_get_temp_dir().'/cbs-storage-'.uniqid();
        mkdir($this->storage.'/app/backups', 0777, true);
        $this->app->useStoragePath($this->storage);

        config(['backup.path' => $this->storage.'/app/backups', 'backup.cloud.enabled' => true]);
        $this->bucket = Storage::fake('r2_backups');
        $this->cloud = app(CloudBackupService::class);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        File::deleteDirectory($this->storage);
        parent::tearDown();
    }

    /** Hace una "copia de la base" con la fecha actual (de prueba) y la sube. */
    private function push(string $at): array
    {
        Carbon::setTestNow(Carbon::parse($at));
        $file = $this->storage.'/app/backups/db-barbershop-'.Carbon::now()->format('Ymd-His').'.sql.gz';
        file_put_contents($file, str_repeat('x', 200));

        return $this->cloud->pushDatabase($file);
    }

    public function test_first_push_fills_every_tier_and_later_ones_only_when_due(): void
    {
        $this->assertSame([
            'diarios/db-barbershop-20261101-030000.sql.gz',
            'semanales/db-barbershop-20261101-030000.sql.gz',
            'mensuales/db-barbershop-20261101-030000.sql.gz',
        ], $this->push('2026-11-01 03:00'));

        // Al día siguiente: solo la diaria.
        $this->assertSame(['diarios/db-barbershop-20261102-030000.sql.gz'], $this->push('2026-11-02 03:00'));

        // A la semana: diaria + semanal.
        $this->assertSame([
            'diarios/db-barbershop-20261108-030000.sql.gz',
            'semanales/db-barbershop-20261108-030000.sql.gz',
        ], $this->push('2026-11-08 03:00'));

        // Mes nuevo: diaria + mensual (la semanal todavía no toca).
        $this->assertSame([
            'diarios/db-barbershop-20261201-030000.sql.gz',
            'semanales/db-barbershop-20261201-030000.sql.gz',
            'mensuales/db-barbershop-20261201-030000.sql.gz',
        ], $this->push('2026-12-01 03:00'));
        $this->assertSame(['diarios/db-barbershop-20261202-030000.sql.gz'], $this->push('2026-12-02 03:00'));
    }

    public function test_prune_applies_retention_but_keeps_the_newest_of_each_tier(): void
    {
        $put = fn (string $path) => $this->bucket->put($path, 'x');
        $put('diarios/db-barbershop-20261120-030000.sql.gz');  // 15 días: se borra
        $put('diarios/db-barbershop-20261129-030000.sql.gz');  // 6 días: queda
        $put('semanales/db-barbershop-20261001-030000.sql.gz'); // 65 días: se borra
        $put('semanales/db-barbershop-20261020-030000.sql.gz'); // 46 días, pero es la última semanal: queda
        $put('mensuales/db-barbershop-20260901-030000.sql.gz'); // la única mensual: queda
        $put('conservadas/db-barbershop-20250101-030000.sql.gz'); // no vence
        $put('diarios/notas.txt'); // no es una copia: no se toca

        Carbon::setTestNow(Carbon::parse('2026-12-05 03:00'));
        $deleted = $this->cloud->prune();

        $this->assertEqualsCanonicalizing([
            'diarios/db-barbershop-20261120-030000.sql.gz',
            'semanales/db-barbershop-20261001-030000.sql.gz',
        ], $deleted);
        $this->bucket->assertExists([
            'diarios/db-barbershop-20261129-030000.sql.gz',
            'semanales/db-barbershop-20261020-030000.sql.gz',
            'mensuales/db-barbershop-20260901-030000.sql.gz',
            'conservadas/db-barbershop-20250101-030000.sql.gz',
            'diarios/notas.txt',
        ]);
    }

    public function test_sync_files_uploads_only_changes_and_moves_deleted_ones_to_trash(): void
    {
        File::ensureDirectoryExists($this->storage.'/app/public/uploads');
        File::ensureDirectoryExists($this->storage.'/app/private/purchases');
        file_put_contents($this->storage.'/app/public/uploads/a.webp', 'foto a');
        file_put_contents($this->storage.'/app/public/uploads/b.webp', 'foto b');
        file_put_contents($this->storage.'/app/private/purchases/factura.pdf', 'pdf');

        $this->assertSame(['uploaded' => 3, 'trashed' => 0], $this->cloud->syncFiles());
        $this->bucket->assertExists('archivos/private/purchases/factura.pdf');

        // Sin cambios: no sube nada.
        $this->assertSame(['uploaded' => 0, 'trashed' => 0], $this->cloud->syncFiles());

        unlink($this->storage.'/app/public/uploads/b.webp');
        file_put_contents($this->storage.'/app/public/uploads/c.webp', 'foto c');

        $this->assertSame(['uploaded' => 1, 'trashed' => 1], $this->cloud->syncFiles());
        $this->bucket->assertMissing('archivos/public/uploads/b.webp');
        $this->bucket->assertExists('papelera/public/uploads/b.webp');

        // Servidor nuevo: se bajan de vuelta.
        File::deleteDirectory($this->storage.'/app/public');
        $this->assertSame(2, $this->cloud->pullFiles());
        $this->assertFileExists($this->storage.'/app/public/uploads/c.webp');
    }

    public function test_keep_find_delete_and_download(): void
    {
        $this->push('2026-11-01 03:00'); // queda en los tres niveles
        $name = 'db-barbershop-20261101-030000.sql.gz';

        // En varios niveles: para borrar o conservar se pide la ruta.
        $this->artisan('app:backup-cloud', ['action' => 'delete', 'backup' => $name, '--force' => true])
            ->expectsOutputToContain('varios niveles')
            ->assertExitCode(1);

        $this->artisan('app:backup-cloud', ['action' => 'keep', 'backup' => "mensuales/{$name}"])->assertExitCode(0);
        $this->bucket->assertExists("conservadas/{$name}");

        $this->artisan('app:backup-cloud', ['action' => 'delete', 'backup' => "diarios/{$name}", '--force' => true])
            ->assertExitCode(0);
        $this->bucket->assertMissing("diarios/{$name}");

        // Fuera de las carpetas de copias no se toca nada.
        $this->bucket->put('archivos/public/x.webp', 'x');
        $this->artisan('app:backup-cloud', ['action' => 'delete', 'backup' => 'archivos/public/x.webp', '--force' => true])
            ->assertExitCode(1);
        $this->bucket->assertExists('archivos/public/x.webp');

        unlink($this->storage."/app/backups/{$name}");
        $this->artisan('app:backup-cloud', ['action' => 'download', 'backup' => "conservadas/{$name}"])->assertExitCode(0);
        $this->assertFileExists($this->storage."/app/backups/{$name}");

        $this->artisan('app:backup-cloud')
            ->expectsOutputToContain('Espacio usado')
            ->assertExitCode(0);
    }

    public function test_command_explains_when_cloud_is_not_configured(): void
    {
        config(['backup.cloud.enabled' => false]);

        $this->artisan('app:backup-cloud')
            ->expectsOutputToContain('BACKUP_R2_')
            ->assertExitCode(1);
    }
}
