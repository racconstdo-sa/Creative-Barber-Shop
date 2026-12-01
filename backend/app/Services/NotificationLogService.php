<?php

namespace App\Services;

use App\Jobs\SendNotification;
use App\Models\NotificationLog;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;

class NotificationLogService
{
    /**
     * Canal y destinatario para avisar a un cliente: correo si dejó uno válido,
     * si no WhatsApp al teléfono. Sin datos de contacto queda como registro interno.
     *
     * @return array{channel: string, recipient: ?string}
     */
    public static function customerTarget(?string $email, ?string $phone): array
    {
        $email = trim((string) $email);
        if ($email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return ['channel' => 'email', 'recipient' => $email];
        }

        $phone = trim((string) $phone);
        if ($phone !== '') {
            return ['channel' => 'whatsapp', 'recipient' => $phone];
        }

        return ['channel' => 'system', 'recipient' => null];
    }

    public function log(array $attributes): ?NotificationLog
    {
        try {
            $log = NotificationLog::create($attributes + ['status' => $attributes['status'] ?? 'logged']);
            if (in_array($log->channel, ['email', 'whatsapp'], true)) {
                SendNotification::dispatch($log->id)->afterCommit();
            }
            return $log->fresh();
        } catch (\Throwable $e) {
            report($e);
            return null;
        }
    }

    public function attemptSend(NotificationLog $log): void
    {
        try {
            if ($log->status === 'sent') return;
            if ($log->channel === 'email') {
                $this->sendEmail($log);
            } elseif ($log->channel === 'whatsapp') {
                $this->sendWhatsApp($log);
            }
        } catch (\Throwable $e) {
            report($e);
            $log->update(['status' => 'failed', 'meta' => array_merge($log->meta ?? [], ['error' => $e->getMessage()])]);
        }
    }

    private function sendEmail(NotificationLog $log): void
    {
        $to = $log->recipient;
        if (!$to || !filter_var($to, FILTER_VALIDATE_EMAIL)) {
            $log->update(['status' => 'skipped', 'meta' => array_merge($log->meta ?? [], ['skip_reason' => 'recipient_invalid'])]);
            return;
        }
        $mailer = config('mail.default');
        $from = config('mail.from.address');
        // If mail is not configured beyond log/array, mark as logged/skipped to avoid false positives.
        if (in_array($mailer, ['log', 'array', null, ''], true) || !$from) {
            $log->update(['status' => 'logged', 'meta' => array_merge($log->meta ?? [], ['skip_reason' => 'mail_not_configured'])]);
            return;
        }
        Mail::raw($log->body ?? ($log->subject ?? 'Notificación '.config('app.name')), function ($message) use ($log, $to) {
            $message->to($to)->subject($log->subject ?? 'Notificación '.config('app.name'));
        });
        $log->update(['status' => 'sent', 'sent_at' => now(), 'meta' => array_merge($log->meta ?? [], ['provider' => 'mail'])]);
    }

    private function sendWhatsApp(NotificationLog $log): void
    {
        $whatsapp = app(WhatsAppService::class);
        $to = WhatsAppService::normalize($log->recipient);

        if (! $whatsapp->isConfigured()) {
            // Sin proveedor: queda registrado con el enlace wa.me para mandarlo a mano.
            $log->update(['status' => 'logged', 'meta' => array_merge($log->meta ?? [], [
                'skip_reason' => 'whatsapp_not_configured',
                'wa_link' => $to ? 'https://wa.me/'.$to.'?text='.rawurlencode((string) $log->body) : null,
            ])]);

            return;
        }

        if (! $to) {
            $log->update(['status' => 'skipped', 'meta' => array_merge($log->meta ?? [], ['skip_reason' => 'recipient_invalid'])]);

            return;
        }

        // Si el proveedor falla, attemptSend() marca la fila como failed con el error.
        $result = $whatsapp->send($to, (string) ($log->body ?? $log->subject), [
            'subject' => $log->subject,
            'type' => $log->type,
            'meta' => $log->meta,
        ]);

        $log->update(['status' => 'sent', 'sent_at' => now(), 'meta' => array_merge($log->meta ?? [], $result)]);
    }
}
