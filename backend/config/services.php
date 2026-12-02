<?php

return [
    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID'),
    ],
    // WhatsApp por el servicio interno whatsapp-web.js (carpeta whatsapp/, README › WhatsApp).
    'whatsapp' => [
        'service_url' => env('WHATSAPP_SERVICE_URL'), // en Docker: http://whatsapp:3000
        'token' => env('WHATSAPP_TOKEN'), // el mismo que usa el servicio
        'default_country' => env('WHATSAPP_DEFAULT_COUNTRY', '502'),
    ],
    // Pagos en línea (seña al reservar). Claves en app.recurrente.com → Desarrolladores y API.
    'recurrente' => [
        'secret_key' => env('RECURRENTE_SECRET_KEY'),
        'webhook_secret' => env('RECURRENTE_WEBHOOK_SECRET'),
        // Minutos para pagar antes de liberar el turno.
        'hold_minutes' => (int) env('RECURRENTE_HOLD_MINUTES', 30),
    ],
    // Correo transaccional (MAIL_MAILER=resend). La API key se crea en resend.com → API Keys.
    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],
];
