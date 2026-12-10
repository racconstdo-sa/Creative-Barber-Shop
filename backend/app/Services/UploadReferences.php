<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Qué archivos de storage/app/public/uploads usa todavía la app. Revisa todas las columnas de
 * texto de todas las tablas (productos, equipo, galería, configuración del sitio, plantillas…),
 * así una columna nueva con fotos queda cubierta sin tocar este código.
 *
 * No se cuentan los registros históricos (bitácora, avisos enviados): una foto que solo
 * aparece en el "antes" de un cambio ya no se usa.
 */
class UploadReferences
{
    /** Tablas internas o de historial: lo que mencionan no cuenta como uso. */
    private const SKIP_TABLES = [
        'migrations', 'cache', 'cache_locks', 'jobs', 'job_batches', 'failed_jobs', 'sessions',
        'password_reset_tokens', 'personal_access_tokens', 'audit_logs', 'notification_logs',
    ];

    private const TEXT_TYPES = ['char', 'varchar', 'text', 'tinytext', 'mediumtext', 'longtext', 'json', 'string'];

    /** @return array<string, true> nombre de archivo (sin carpeta) => true */
    public function used(): array
    {
        $used = [];
        foreach (Schema::getTableListing(schemaQualified: false) as $table) {
            if (in_array($table, self::SKIP_TABLES, true)) {
                continue;
            }
            foreach (Schema::getColumns($table) as $column) {
                $type = strtolower((string) ($column['type_name'] ?? ''));
                if (! in_array($type, self::TEXT_TYPES, true)) {
                    continue;
                }
                $name = $column['name'];
                // Sin la barra: en JSON se guarda escapada (uploads\/foto.webp).
                DB::table($table)->where($name, 'like', '%uploads%')->orderBy($name)->select($name)
                    ->chunk(500, function ($rows) use ($name, &$used) {
                        foreach ($rows as $row) {
                            // En JSON las barras vienen escapadas (uploads\/archivo.webp), a veces dos veces.
                            $value = str_replace('\\', '', (string) $row->{$name});
                            preg_match_all('#uploads/([A-Za-z0-9._-]+)#', $value, $m);
                            foreach ($m[1] as $file) {
                                $used[$file] = true;
                            }
                        }
                    });
            }
        }

        return $used;
    }
}
