<?php

namespace App\Console\Commands;

use App\Services\WhatsAppService;
use Illuminate\Console\Command;

/**
 *   php artisan app:test-whatsapp 55551234
 */
class TestWhatsApp extends Command
{
    protected $signature = 'app:test-whatsapp {phone : Teléfono de destino (8 dígitos o internacional)} {--message= : Texto a enviar}';

    protected $description = 'Manda un WhatsApp de prueba por el número vinculado.';

    public function handle(WhatsAppService $whatsapp): int
    {
        if (! $whatsapp->isConfigured()) {
            $this->error('WhatsApp no está configurado. Revisá WHATSAPP_SERVICE_URL y WHATSAPP_TOKEN (README › WhatsApp).');

            return self::FAILURE;
        }

        $status = $whatsapp->status();
        $this->line('Estado: '.$status['status'].(isset($status['me']['number']) ? ' (+'.$status['me']['number'].')' : ''));
        if ($status['status'] !== 'connected') {
            $this->error('El número no está vinculado. Escaneá el QR en Admin › Notificaciones.');

            return self::FAILURE;
        }

        $to = WhatsAppService::normalize((string) $this->argument('phone'));
        if (! $to) {
            $this->error('Ese teléfono no es válido.');

            return self::FAILURE;
        }

        try {
            $result = $whatsapp->send($to, (string) ($this->option('message') ?: 'Prueba de WhatsApp desde '.config('app.name').'.'));
        } catch (\Throwable $e) {
            $this->error('No se pudo enviar: '.$e->getMessage());

            return self::FAILURE;
        }

        $this->info("En cola para +{$to} (posición {$result['position']}). Sale después de la pausa entre mensajes.");

        return self::SUCCESS;
    }
}
