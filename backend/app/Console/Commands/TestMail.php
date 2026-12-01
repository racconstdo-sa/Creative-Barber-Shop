<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\Mail;

/**
 * Manda un correo de prueba con la configuración actual (MAIL_*, RESEND_API_KEY)
 * y muestra el error del proveedor si falla.
 *
 *   php artisan app:test-mail tu@correo.com
 */
class TestMail extends Command
{
    protected $signature = 'app:test-mail {to : Correo de destino}';

    protected $description = 'Envía un correo de prueba para verificar la configuración de correo.';

    public function handle(): int
    {
        $to = (string) $this->argument('to');
        if (! filter_var($to, FILTER_VALIDATE_EMAIL)) {
            $this->error('Ese correo no es válido.');

            return self::FAILURE;
        }

        $mailer = (string) config('mail.default');
        $from = (string) config('mail.from.address');

        $this->line("Mailer: {$mailer}");
        $this->line('Remitente: '.($from !== '' ? $from : '(sin MAIL_FROM_ADDRESS)'));

        if (in_array($mailer, ['log', 'array'], true)) {
            $this->warn("MAIL_MAILER={$mailer}: el correo no sale, queda en el log. Para Resend usá MAIL_MAILER=resend.");
        }
        if ($mailer === 'resend' && blank(config('services.resend.key'))) {
            $this->error('Falta RESEND_API_KEY.');

            return self::FAILURE;
        }
        if ($from === '') {
            $this->error('Falta MAIL_FROM_ADDRESS (con Resend tiene que ser de un dominio verificado).');

            return self::FAILURE;
        }

        try {
            Mail::raw(
                'Si te llegó este correo, el envío desde '.config('app.name').' funciona.',
                fn ($message) => $message->to($to)->subject('Prueba de correo · '.config('app.name')),
            );
        } catch (\Throwable $e) {
            $this->error('No se pudo enviar: '.$e->getMessage());

            return self::FAILURE;
        }

        $this->info("Enviado a {$to}.");

        return self::SUCCESS;
    }
}
