<?php

namespace Tests\Feature;

use App\Services\BackupService;
use Tests\TestCase;

class BackupTest extends TestCase
{
    private string $dir;

    protected function setUp(): void
    {
        parent::setUp();
        $this->dir = sys_get_temp_dir().'/cbs-backups-'.uniqid();
        config(['backup.path' => $this->dir]);
    }

    protected function tearDown(): void
    {
        foreach (glob($this->dir.'/*') ?: [] as $file) {
            @unlink($file);
        }
        @rmdir($this->dir);
        parent::tearDown();
    }

    public function test_prune_deletes_only_old_backup_files(): void
    {
        $service = app(BackupService::class);
        $dir = $service->directory();

        $old = $dir.'/db-casanueve-20260101-030000.sql.gz';
        $recent = $dir.'/db-casanueve-20261120-030000.sql.gz';
        $oldUploads = $dir.'/uploads-20260101-030000.tar.gz';
        $unrelated = $dir.'/notas.txt';
        foreach ([$old, $recent, $oldUploads, $unrelated] as $file) {
            file_put_contents($file, 'x');
        }
        touch($old, strtotime('-30 days'));
        touch($oldUploads, strtotime('-30 days'));
        touch($unrelated, strtotime('-30 days'));

        $deleted = $service->prune(14);

        $this->assertEqualsCanonicalizing([basename($old), basename($oldUploads)], $deleted);
        $this->assertFileExists($recent);
        $this->assertFileExists($unrelated);
        $this->assertCount(1, $service->list());
    }

    public function test_backup_refuses_non_mysql_connections(): void
    {
        // Los tests corren con SQLite: el comando tiene que fallar con un mensaje claro.
        $this->artisan('app:backup', ['--no-uploads' => true])
            ->expectsOutputToContain('MySQL/MariaDB')
            ->assertExitCode(1);
    }

    public function test_restore_rejects_unknown_file(): void
    {
        $this->artisan('app:restore', ['file' => 'no-existe.sql.gz', '--force' => true])
            ->assertExitCode(1);
    }
}
