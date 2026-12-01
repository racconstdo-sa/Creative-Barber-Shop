<?php

return [
    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID'),
    ],
    // WhatsApp (ver App\Services\WhatsAppService y README › WhatsApp).
    'whatsapp' => [
        'provider' => env('WHATSAPP_PROVIDER'), // meta | twilio | webhook
        'default_country' => env('WHATSAPP_DEFAULT_COUNTRY', '502'),
        // meta (WhatsApp Cloud API)
        'token' => env('WHATSAPP_TOKEN'),
        'phone_number_id' => env('WHATSAPP_PHONE_NUMBER_ID'),
        'template' => env('WHATSAPP_TEMPLATE'),
        'template_lang' => env('WHATSAPP_TEMPLATE_LANG', 'es'),
        'graph_version' => env('WHATSAPP_GRAPH_VERSION', 'v21.0'),
        // twilio
        'twilio_sid' => env('TWILIO_SID'),
        'twilio_token' => env('TWILIO_TOKEN'),
        'twilio_from' => env('TWILIO_WHATSAPP_FROM'),
        // webhook propio
        'webhook_url' => env('WHATSAPP_WEBHOOK_URL'),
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
