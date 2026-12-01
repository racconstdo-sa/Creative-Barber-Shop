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

    protected $description = 'Envía un WhatsApp de prueba con el proveedor configurado.';

    public function handle(WhatsAppService $whatsapp): int
    {
        $provider = $whatsapp->provider() ?: '(ninguno)';
        $this->line("Proveedor: {$provider}");

        if (! $whatsapp->isConfigured()) {
            $this->error('WhatsApp no está configurado. Revisá WHATSAPP_PROVIDER y sus claves (README › WhatsApp).');

            return self::FAILURE;
        }

        $to = WhatsAppService::normalize((string) $this->argument('phone'));
        if (! $to) {
            $this->error('Ese teléfono no es válido.');

            return self::FAILURE;
        }

        if ($whatsapp->provider() === 'meta' && blank(config('services.whatsapp.template'))) {
            $this->warn('Sin WHATSAPP_TEMPLATE: el texto libre solo llega si ese número te escribió en las últimas 24 h.');
        }

        try {
            $result = $whatsapp->send($to, (string) ($this->option('message') ?: 'Prueba de WhatsApp desde '.config('app.name').'.'));
        } catch (\Throwable $e) {
            $this->error('No se pudo enviar: '.$e->getMessage());

            return self::FAILURE;
        }

        $this->info("Enviado a +{$to}".($result['message_id'] ? " (id {$result['message_id']})" : '').'.');

        return self::SUCCESS;
    }
}
