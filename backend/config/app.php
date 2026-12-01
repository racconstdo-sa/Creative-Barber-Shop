<?php

/*
|--------------------------------------------------------------------------
| Configuración de la aplicación
|--------------------------------------------------------------------------
|
| Laravel 12 mezcla este archivo con la configuración base del framework,
| así que acá solo van los valores propios del proyecto. El más importante
| es la zona horaria: todos los turnos se manejan en hora de Guatemala.
|
*/

return [
    'name' => env('APP_NAME', 'Creative Barber Shop'),
    'env' => env('APP_ENV', 'production'),
    'debug' => (bool) env('APP_DEBUG', false),
    'url' => env('APP_URL', 'http://localhost'),
    // URL pública del sitio (SPA). Se usa en enlaces de correos, p. ej. restablecer contraseña.
    'frontend_url' => env('FRONTEND_URL', 'http://localhost:5175'),

    // Datos de demostración (barberos, servicios, productos, galería, premios,
    // cuentas de prueba y turnos de ejemplo). Apagado por defecto: una base nueva
    // arranca vacía y todo se carga desde el panel. phpunit.xml lo activa para los tests.
    'seed_demo' => (bool) env('SEED_DEMO', false),

    // Correo que recibe un aviso cuando algo falla en producción (vacío = sin avisos).
    'alert_email' => env('ALERT_EMAIL'),
    'error_alerts' => (bool) env('ERROR_ALERTS', env('APP_ENV') === 'production'),
    'timezone' => env('APP_TIMEZONE', 'America/Guatemala'),
    'locale' => env('APP_LOCALE', 'es'),
    'fallback_locale' => env('APP_FALLBACK_LOCALE', 'en'),
    'faker_locale' => env('APP_FAKER_LOCALE', 'es_ES'),
    'cipher' => 'AES-256-CBC',
    'key' => env('APP_KEY'),
];
