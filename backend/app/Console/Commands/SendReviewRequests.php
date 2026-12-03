<?php

namespace App\Console\Commands;

use App\Services\MessageTemplates;
use App\Models\Appointment;
use App\Models\Review;
use App\Models\Setting;
use App\Services\NotificationLogService;
use Illuminate\Console\Command;
use Illuminate\Support\Str;

/**
 * Unas horas después de validar el turno, pide una reseña con un enlace propio.
 * Un pedido por turno; se manda dentro de las 48 h siguientes al corte.
 */
class SendReviewRequests extends Command
{
    protected $signature = 'app:send-review-requests';

    protected $description = 'Pide una reseña a los clientes que se cortaron hace unas horas.';

    public function handle(NotificationLogService $notifications): int
    {
        $hours = Setting::customerRules()['review_request_hours'];
        if ($hours <= 0) {
            $this->info('Pedido de reseñas apagado.');

            return self::SUCCESS;
        }

        $appointments = Appointment::with(['barber', 'service'])
            ->where('status', Appointment::STATUS_COMPLETED)
            ->whereNotNull('checked_in_at')
            ->where('checked_in_at', '<=', now()->subHours($hours))
            ->where('checked_in_at', '>=', now()->subHours($hours + 48))
            ->whereDoesntHave('review')
            ->get();

        $site = rtrim((string) config('app.frontend_url'), '/');
        $sent = 0;

        foreach ($appointments as $appointment) {
            $review = Review::create([
                'appointment_id' => $appointment->id,
                'user_id' => $appointment->user_id,
                'barber_id' => $appointment->barber_id,
                'service_id' => $appointment->service_id,
                'token' => Str::random(40),
                'customer_name' => $appointment->customer_name,
                'requested_at' => now(),
            ]);

            $link = "{$site}/resena/{$review->token}";

            $notifications->log([
                'user_id' => $appointment->user_id,
                'type' => 'review.request',
                ...NotificationLogService::customerTarget($appointment->customer_email, $appointment->customer_phone),
                'subject' => '¿Cómo te fue con tu corte?',
                'template' => ['review.request', [
                    'nombre' => MessageTemplates::firstName($appointment->customer_name), 'cliente' => (string) $appointment->customer_name,
                    'barbero' => (string) ($appointment->barber?->name ?? ''), 'servicio' => (string) ($appointment->service?->name ?? ''), 'enlace' => $link,
                ]],
                'related_type' => 'review',
                'related_id' => $review->id,
                'meta' => ['link' => $link],
            ]);
            $sent++;
        }

        $this->info("Pedidos de reseña: {$sent}");

        return self::SUCCESS;
    }
}
