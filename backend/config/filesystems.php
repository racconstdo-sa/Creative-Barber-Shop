<?php

// Solo se agregan discos: Laravel completa "local", "public" y "s3" con sus valores por defecto.
return [
    'disks' => [
        // Cloudflare R2 (compatible con S3) para las copias de seguridad. Ver config/backup.php.
        'r2_backups' => [
            'driver' => 's3',
            'key' => env('BACKUP_R2_ACCESS_KEY_ID'),
            'secret' => env('BACKUP_R2_SECRET_ACCESS_KEY'),
            'region' => 'auto',
            'bucket' => env('BACKUP_R2_BUCKET'),
            // https://<ID de la cuenta>.r2.cloudflarestorage.com
            'endpoint' => env('BACKUP_R2_ENDPOINT'),
            'use_path_style_endpoint' => true,
            'visibility' => 'private',
            'throw' => true,
            'report' => false,
            // R2 no necesita las sumas de verificación extra que el SDK agrega por defecto.
            'request_checksum_calculation' => 'when_required',
            'response_checksum_validation' => 'when_required',
        ],
    ],
];
