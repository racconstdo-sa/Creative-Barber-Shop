<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\Order;
use App\Models\Product;
use App\Models\Review;
use App\Models\User;
use App\Support\Phone;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;

/**
 * Avisos al equipo (admin, recepción…): pedidos, stock bajo, reservas, reprogramaciones,
 * cancelaciones, reseñas bajas y WhatsApp caído. Salen por WhatsApp o correo según los
 * datos de cada persona; a quién le llega cada uno se define en Admin › Notificaciones › Reglas.
 * Nunca se avisa a quien hizo el cambio.
 */
class StaffAlertService
{
    public function __construct(private readonly NotificationLogService $notifications) {}

    public function orderCreated(Order $order): void
    {
        $order->loadMissing('items');
        $items = $order->items->map(fn ($item) => "• {$item->quantity} × {$item->name}")->implode("\n");

        $this->send('staff.order_created', 'Pedido nuevo · '.$order->code, MessageTemplates::orderVars($order) + [
            'telefono' => Phone::format($order->customer_phone) ?? (string) $order->customer_phone,
            'productos' => $items,
        ], 'order', $order->id, ['code' => $order->code]);
    }

    /** Por defecto solo cuando cancela el cliente: si lo cancela el equipo, el equipo ya lo sabe. */
    public function orderCancelled(Order $order): void
    {
        $actor = auth('sanctum')->user();
        if ($actor instanceof User && $actor->isStaff() && (NotificationRules::rule('staff.order_cancelled')['only_customers'] ?? true)) {
            return;
        }
        $order->loadMissing('items');

        $this->send('staff.order_cancelled', 'Pedido cancelado · '.$order->code, MessageTemplates::orderVars($order) + [
            'telefono' => Phone::format($order->customer_phone) ?? (string) $order->customer_phone,
            'productos' => $order->items->map(fn ($item) => "• {$item->quantity} × {$item->name}")->implode("\n"),
        ], 'order', $order->id, ['code' => $order->code]);
    }

    /** Solo cuando la venta cruza el punto de reorden o deja el producto en cero, no en cada venta. */
    public function stockChanged(Product $product, int $before, int $after): void
    {
        $min = max(0, (int) $product->reorder_point);
        $crossed = ($before > $min && $after <= $min) || ($before > 0 && $after <= 0);
        if (! $crossed) {
            return;
        }

        $this->send('staff.low_stock', ($after <= 0 ? 'Sin stock' : 'Stock bajo').' · '.$product->name, [
            'producto' => (string) $product->name,
            'stock' => (string) max(0, $after),
            'minimo' => (string) $min,
        ], 'product', $product->id, ['stock' => $after, 'reorder_point' => $min]);
    }

    public function appointmentCreated(Appointment $appointment): void
    {
        $this->appointment('staff.appointment_created', 'Reserva nueva', $appointment);
    }

    public function appointmentCancelled(Appointment $appointment): void
    {
        $this->appointment('staff.appointment_cancelled', 'Cita cancelada', $appointment);
    }

    public function appointmentMoved(Appointment $appointment, string $oldDate, string $oldTime): void
    {
        $this->appointment('staff.appointment_rescheduled', 'Cita reprogramada', $appointment, [
            'antes' => Carbon::parse($oldDate)->format('d/m/Y').' '.substr($oldTime, 0, 5),
        ]);
    }

    public function reviewSubmitted(Review $review): void
    {
        $max = (int) (NotificationRules::rule('staff.review_low')['max_rating'] ?? 2);
        if ((int) $review->rating > $max) {
            return;
        }
        $review->loadMissing(['appointment', 'barber', 'service']);

        $this->send('staff.review_low', "Reseña de {$review->rating}/5", [
            'cliente' => (string) ($review->customer_name ?: $review->appointment?->customer_name ?: 'Un cliente'),
            'barbero' => (string) ($review->barber?->name ?? ''),
            'servicio' => (string) ($review->service?->name ?? ''),
            'estrellas' => (string) $review->rating,
            'comentario' => (string) ($review->comment ?? ''),
        ], 'review', $review->id, ['rating' => (int) $review->rating]);
    }

    /**
     * El servicio avisó que se perdió la sesión. Sale por correo (WhatsApp justamente no anda)
     * y como mucho una vez cada media hora, por si la sesión se cae y vuelve varias veces.
     * Si la desvincularon a propósito desde el panel, no se avisa.
     */
    public function whatsappDisconnected(): void
    {
        if (Cache::has('whatsapp:manual-logout') || ! Cache::add('staff-alert:whatsapp-disconnected', true, now()->addMinutes(30))) {
            return;
        }

        $this->send('staff.whatsapp_disconnected', 'WhatsApp desconectado', [], null, null, [], emailOnly: true);
    }

    private function appointment(string $type, string $subject, Appointment $appointment, array $extra = []): void
    {
        // Las citas pasadas (cierres, correcciones) no son novedad para nadie.
        if ($appointment->date->lt(Carbon::today())) {
            return;
        }
        // Por defecto solo avisa lo que hizo el cliente: lo que carga el equipo ya lo sabe el equipo.
        $actor = auth('sanctum')->user();
        if (($actor instanceof User && $actor->isStaff()) && (NotificationRules::rule($type)['only_customers'] ?? true)) {
            return;
        }

        $this->send($type, $subject.' · '.$appointment->code, MessageTemplates::appointmentVars($appointment) + $extra + [
            'telefono' => Phone::format($appointment->customer_phone) ?? (string) $appointment->customer_phone,
        ], 'appointment', $appointment->id, ['code' => $appointment->code]);
    }

    private function send(string $type, string $subject, array $vars, ?string $relatedType, ?int $relatedId, array $meta, bool $emailOnly = false): void
    {
        if (! NotificationRules::enabled($type)) {
            return;
        }
        $actorId = auth('sanctum')->id();

        foreach (NotificationRules::recipients($type) as $user) {
            if ($actorId && $user->id === $actorId) {
                continue;
            }
            $target = $emailOnly
                ? ['channel' => $user->email ? 'email' : 'system', 'recipient' => $user->email, 'fallback_email' => null]
                : NotificationLogService::customerTarget($user->email, $user->phone);

            $this->notifications->log([
                'user_id' => $user->id,
                'type' => $type,
                ...$target,
                'subject' => $subject,
                'template' => [$type, $vars],
                'related_type' => $relatedType,
                'related_id' => $relatedId,
                'meta' => $meta,
            ]);
        }
    }
}
