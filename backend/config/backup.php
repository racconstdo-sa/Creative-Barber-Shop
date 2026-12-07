<?php

return [
    // Carpeta donde quedan las copias (dentro de storage/, fuera del repositorio).
    'path' => env('BACKUP_PATH', storage_path('app/backups')),

    // Días que se conservan. Las copias más viejas se borran al hacer una nueva.
    'keep_days' => (int) env('BACKUP_KEEP_DAYS', 14),

    // Incluir los archivos subidos (fotos del panel y comprobantes de compras) en la copia diaria.
    'include_uploads' => (bool) env('BACKUP_INCLUDE_UPLOADS', true),

    // Validar el certificado TLS de MySQL. Dentro de la red de Docker el servidor usa
    // un certificado autofirmado, así que por defecto no se valida. Si la base está en
    // otro servidor con certificado válido, poné BACKUP_SSL_VERIFY=true.
    'ssl_verify' => (bool) env('BACKUP_SSL_VERIFY', false),

    // Copia fuera del servidor en Cloudflare R2. Se activa sola cuando están las cuatro
    // variables BACKUP_R2_* (ver README › Copias en Cloudflare R2).
    'cloud' => [
        'enabled' => filled(env('BACKUP_R2_BUCKET')) && filled(env('BACKUP_R2_ENDPOINT'))
            && filled(env('BACKUP_R2_ACCESS_KEY_ID')) && filled(env('BACKUP_R2_SECRET_ACCESS_KEY')),
        'disk' => 'r2_backups',

        // Días que se conserva cada nivel. "conservadas/" no vence nunca.
        'retention' => [
            'diarios' => (int) env('BACKUP_CLOUD_DAILY_DAYS', 7),
            'semanales' => (int) env('BACKUP_CLOUD_WEEKLY_DAYS', 30),
            'mensuales' => (int) env('BACKUP_CLOUD_MONTHLY_DAYS', 32),
        ],

        // Espejo de los archivos subidos (cada archivo se sube una sola vez, no un .tar por día).
        'files' => (bool) env('BACKUP_CLOUD_FILES', true),

        // Avisar (ALERT_EMAIL) si el bucket pasa de este tamaño. El plan gratis de R2 cubre 10 GB.
        'warn_gb' => (float) env('BACKUP_CLOUD_WARN_GB', 8),
    ],
];
