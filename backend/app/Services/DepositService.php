<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\Setting;
use Illuminate\Support\Facades\DB;

/**
 * Seña en línea: el turno queda "pendiente" hasta que Recurrente confirma el pago.
 * Si no se paga en RECURRENTE_HOLD_MINUTES, se cancela solo y el lugar se libera.
 */
class DepositService
{
    public function __construct(private readonly RecurrenteService $recurrente) {}

    /** Monto de la seña a cobrar ahora (0 = no se pide). */
    public function requiredCents(): int
    {
        $deposit = Setting::deposit();

        return $deposit['enabled'] && $this->recurrente->isConfigured() ? (int) $deposit['amount_cents'] : 0;
    }

    /** Crea el checkout y lo guarda en el turno. Devuelve la URL de pago. */
    public function start(Appointment $appointment): string
    {
        $base = rtrim((string) config('app.frontend_url'), '/').'/turno/'.$appointment->manage_token;
        $site = Setting::site();

        $checkout = $this->recurrente->createCheckout(
            'Seña · '.($appointment->service?->name ?? 'Turno').' · '.($site['name'] ?? config('app.name')),
            (int) $appointment->deposit_cents,
            $base.'?pago=ok',
            $base.'?pago=cancelado',
            ['appointment_code' => $appointment->code],
            'deposit-'.$appointment->code,
        );

        $appointment->forceFill([
            'deposit_checkout_id' => $checkout['id'],
            'deposit_checkout_url' => $checkout['checkout_url'],
        ])->save();

        return $checkout['checkout_url'];
    }

    /** Marca la seña como pagada y confirma el turno (idempotente). */
    public function markPaid(Appointment $appointment): bool
    {
        $changed = DB::transaction(function () use ($appointment) {
            $locked = Appointment::whereKey($appointment->id)->lockForUpdate()->first();
            if (! $locked || $locked->deposit_status === 'paid') {
                return false;
            }
            $locked->forceFill([
                'deposit_status' => 'paid',
                'deposit_paid_at' => now(),
                // Si el sistema ya lo había liberado por demora y el pago llegó igual, se revisa a mano.
                'status' => $locked->status === Appointment::STATUS_PENDING ? Appointment::STATUS_CONFIRMED : $locked->status,
            ])->save();

            return true;
        });

        if ($changed) {
            $appointment->refresh()->load(['service', 'barber']);
            app(NotificationLogService::class)->log([
                'user_id' => $appointment->user_id,
                'type' => 'appointment.created',
                ...NotificationLogService::customerTarget($appointment->customer_email, $appointment->customer_phone),
                'subject' => 'Cita confirmada '.$appointment->code,
                'body' => "Recibimos tu seña. Cita {$appointment->code} el {$appointment->date->toDateString()} "
                    .substr((string) $appointment->start_time, 0, 5).". Para verla o agregarla al calendario: {$appointment->manageUrl()}",
                'related_type' => 'appointment',
                'related_id' => $appointment->id,
                'meta' => ['code' => $appointment->code, 'deposit_cents' => $appointment->deposit_cents],
            ]);
            if ($appointment->status === Appointment::STATUS_CONFIRMED) {
                app(BarberAlertService::class)->created($appointment);
            }
        }

        return $changed;
    }

    /** Consulta a Recurrente si un turno con seña pendiente ya se pagó (respaldo del webhook). */
    public function refresh(Appointment $appointment): void
    {
        if ($appointment->deposit_status === 'pending' && $appointment->deposit_checkout_id && $this->recurrente->isConfigured()) {
            try {
                $status = $this->recurrente->checkoutStatus($appointment->deposit_checkout_id);
            } catch (\Throwable $e) {
                // Sin conexión con Recurrente se sigue como no pagado (el webhook igual puede confirmarlo).
                report($e);
                $status = null;
            }
            if ($status === 'paid') {
                $this->markPaid($appointment);
            }
        }
    }

    /** Cancela los turnos cuya seña no se pagó a tiempo. */
    public function expireStale(): int
    {
        $limit = now()->subMinutes(max(5, (int) config('services.recurrente.hold_minutes', 30)));
        $count = 0;

        Appointment::where('deposit_status', 'pending')
            ->where('status', Appointment::STATUS_PENDING)
            ->where('created_at', '<', $limit)
            ->get()
            ->each(function (Appointment $appointment) use (&$count) {
                // Última consulta antes de liberar: el pago pudo entrar sin webhook.
                $this->refresh($appointment);
                if ($appointment->fresh()->deposit_status !== 'pending') {
                    return;
                }
                $appointment->update(['status' => Appointment::STATUS_CANCELLED, 'deposit_status' => 'expired']);
                $count++;
            });

        return $count;
    }
}
