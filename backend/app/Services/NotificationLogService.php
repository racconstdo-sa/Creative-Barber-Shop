<?php

namespace App\Services;

use App\Jobs\SendNotification;
use App\Models\NotificationLog;
use Illuminate\Support\Facades\Mail;

class NotificationLogService
{
    /**
     * Canal y destinatario para avisar a un cliente. Con WhatsApp vinculado y un
     * teléfono válido va por WhatsApp (y el correo queda de respaldo por si el número
     * no tiene WhatsApp o se cae la sesión); si no, por correo; si tampoco hay correo,
     * WhatsApp con enlace wa.me para mandarlo a mano. Sin datos queda como registro interno.
     *
     * @return array{channel: string, recipient: ?string, fallback_email: ?string}
     */
    public static function customerTarget(?string $email, ?string $phone): array
    {
        $email = trim((string) $email);
        $email = $email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL) ? $email : null;
        $phone = trim((string) $phone);

        if ($phone !== '' && WhatsAppService::normalize($phone) && app(WhatsAppService::class)->isConfigured()) {
            return ['channel' => 'whatsapp', 'recipient' => $phone, 'fallback_email' => $email];
        }
        if ($email) {
            return ['channel' => 'email', 'recipient' => $email, 'fallback_email' => null];
        }
        if ($phone !== '') {
            return ['channel' => 'whatsapp', 'recipient' => $phone, 'fallback_email' => null];
        }

        return ['channel' => 'system', 'recipient' => null, 'fallback_email' => null];
    }

    /**
     * Registra el aviso y lo manda en segundo plano. Con 'template' => [clave, datos] el
     * cuerpo sale de la plantilla editable (ver MessageTemplates) en vez de 'body'.
     * Si la regla de ese aviso está apagada (Admin › Notificaciones › Reglas) no se registra nada.
     */
    public function log(array $attributes): ?NotificationLog
    {
        try {
            // La regla es la de la plantilla (la seña pagada se registra como appointment.created).
            $rule = $attributes['template'][0] ?? $attributes['type'] ?? null;
            if ($rule !== null && ! NotificationRules::enabled((string) $rule)) {
                return null;
            }
            if (isset($attributes['template'])) {
                [$key, $vars] = $attributes['template'];
                unset($attributes['template']);
                $message = MessageTemplates::apply($key, $vars);
                $attributes['body'] = $message['body'];
                $attributes['meta'] = array_merge($attributes['meta'] ?? [], $message['meta']);
            }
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
            // queued: ya está en la cola del servicio de WhatsApp, que avisa cuando sale.
            if (in_array($log->status, ['sent', 'queued'], true)) return;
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

        if (! $to) {
            if ($this->fallBackToEmail($log, 'recipient_invalid')) return;
            $log->update(['status' => 'skipped', 'meta' => array_merge($log->meta ?? [], ['skip_reason' => 'recipient_invalid'])]);

            return;
        }

        if (! $whatsapp->isConfigured()) {
            // Sin servicio: queda registrado con el enlace wa.me para mandarlo a mano.
            $this->keepForLater($log, 'whatsapp_not_configured', $to);

            return;
        }

        try {
            // Con meta.whatsapp_cover el aviso sale como foto de portada con el texto de pie.
            $image = ($log->meta['whatsapp_cover'] ?? false) ? MessageTemplates::coverPath() : null;
            $result = $whatsapp->send($to, (string) ($log->body ?? $log->subject), (string) $log->id, $image);
        } catch (WhatsAppDisconnected $e) {
            if ($this->fallBackToEmail($log, 'whatsapp_disconnected')) return;
            // Al volver a vincular el número se reintenta solo (ver handleServiceStatus).
            $this->keepForLater($log, 'whatsapp_disconnected', $to);

            return;
        }

        // Si el servicio falla con otro error, attemptSend() marca la fila como failed.
        $log->update(['status' => 'queued', 'meta' => array_merge($log->meta ?? [], $result, ['error' => null, 'skip_reason' => null])]);
    }

    /**
     * Resultado que manda el servicio de WhatsApp cuando un mensaje encolado sale o no.
     *
     * @param  array{ref?: mixed, status?: string, message_id?: ?string, error?: ?string}  $event
     */
    public function handleServiceResult(array $event): void
    {
        $log = NotificationLog::find((int) ($event['ref'] ?? 0));
        if (! $log || $log->channel !== 'whatsapp' || $log->status === 'sent') {
            return;
        }
        $to = WhatsAppService::normalize($log->recipient);

        match ($event['status'] ?? null) {
            'sent' => $log->update(['status' => 'sent', 'sent_at' => now(), 'meta' => array_merge($log->meta ?? [], [
                'message_id' => $event['message_id'] ?? null, 'error' => null, 'skip_reason' => null,
            ])]),
            'failed' => $this->fallBackToEmail($log, 'whatsapp_failed', $event['error'] ?? null)
                || $log->update(['status' => 'failed', 'meta' => array_merge($log->meta ?? [], ['error' => (string) ($event['error'] ?? 'WhatsApp no pudo mandar el mensaje.')])]),
            'expired' => $this->keepForLater($log, 'whatsapp_expired', $to),
            default => null,
        };
    }

    /**
     * Al volver a vincular el número, reintenta lo que quedó esperando por la desconexión
     * en las últimas horas (lo más viejo ya no tiene sentido mandarlo).
     */
    public function handleServiceStatus(string $status): int
    {
        if ($status !== 'connected') {
            return 0;
        }
        $logs = NotificationLog::where('channel', 'whatsapp')
            ->where('status', 'logged')
            ->where('created_at', '>=', now()->subHours(6))
            ->latest('id')->limit(200)->get()
            ->filter(fn (NotificationLog $log) => ($log->meta['skip_reason'] ?? null) === 'whatsapp_disconnected');

        foreach ($logs as $log) {
            SendNotification::dispatch($log->id);
        }

        return $logs->count();
    }

    /** Pasa el aviso al correo de respaldo. False si no hay correo de respaldo. */
    private function fallBackToEmail(NotificationLog $log, string $reason, ?string $error = null): bool
    {
        if (! $log->fallback_email || ! filter_var($log->fallback_email, FILTER_VALIDATE_EMAIL)) {
            return false;
        }
        $log->update([
            'channel' => 'email',
            'recipient' => $log->fallback_email,
            'fallback_email' => null,
            'meta' => array_filter(array_merge($log->meta ?? [], [
                'whatsapp_to' => $log->recipient,
                'whatsapp_unavailable' => $reason,
                'whatsapp_error' => $error,
            ]), fn ($value) => $value !== null),
        ]);
        $this->sendEmail($log);

        return true;
    }

    private function keepForLater(NotificationLog $log, string $reason, ?string $to): void
    {
        $log->update(['status' => 'logged', 'meta' => array_merge($log->meta ?? [], [
            'skip_reason' => $reason,
            'wa_link' => $to ? 'https://wa.me/'.$to.'?text='.rawurlencode((string) $log->body) : null,
        ])]);
    }
}
