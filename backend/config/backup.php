<?php

return [
    // Carpeta donde quedan las copias (dentro de storage/, fuera del repositorio).
    'path' => env('BACKUP_PATH', storage_path('app/backups')),

    // Días que se conservan. Las copias más viejas se borran al hacer una nueva.
    'keep_days' => (int) env('BACKUP_KEEP_DAYS', 14),

    // Incluir las fotos subidas desde el panel (storage/app/public) en la copia diaria.
    'include_uploads' => (bool) env('BACKUP_INCLUDE_UPLOADS', true),

    // Validar el certificado TLS de MySQL. Dentro de la red de Docker el servidor usa
    // un certificado autofirmado, así que por defecto no se valida. Si la base está en
    // otro servidor con certificado válido, poné BACKUP_SSL_VERIFY=true.
    'ssl_verify' => (bool) env('BACKUP_SSL_VERIFY', false),
];
