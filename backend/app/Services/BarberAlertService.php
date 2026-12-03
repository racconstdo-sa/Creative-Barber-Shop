<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\User;
use Illuminate\Support\Carbon;

/**
 * Avisa al barbero (su cuenta vinculada en Admin > Usuarios) cuando le reservan,
 * cancelan o mueven un turno de hoy en adelante. No avisa si el cambio lo hizo
 * él mismo ni si apagó los avisos en su panel.
 */
class BarberAlertService
{
    public function __construct(private readonly NotificationLogService $notifications) {}

    public function created(Appointment $appointment): void
    {
        $this->send($appointment, (int) $appointment->barber_id, 'barber.appointment_created', 'Turno nuevo',
            "Turno nuevo: {$this->describe($appointment)}.");
    }

    public function cancelled(Appointment $appointment): void
    {
        $this->send($appointment, (int) $appointment->barber_id, 'barber.appointment_cancelled', 'Turno cancelado',
            "Se canceló el turno de {$this->describe($appointment)}. Ese horario quedó libre.");
    }

    public function moved(Appointment $appointment, int $oldBarberId, string $oldDate, string $oldTime): void
    {
        $old = Carbon::parse($oldDate)->format('d/m/Y').' '.substr($oldTime, 0, 5);
        if ($oldBarberId !== (int) $appointment->barber_id) {
            // Cambió de barbero: al anterior se le libera, al nuevo le llega como turno nuevo.
            $this->send($appointment, $oldBarberId, 'barber.appointment_cancelled', 'Turno reasignado',
                "El turno de {$appointment->customer_name} del {$old} pasó a otro barbero. Ese horario quedó libre.");
            $this->created($appointment);

            return;
        }

        $this->send($appointment, (int) $appointment->barber_id, 'barber.appointment_moved', 'Turno movido',
            "El turno de {$appointment->customer_name} se movió del {$old} al {$this->when($appointment)}.");
    }

    private function describe(Appointment $appointment): string
    {
        $service = $appointment->service?->name ?? 'servicio';

        return "{$appointment->customer_name} · {$service} · {$this->when($appointment)}";
    }

    private function when(Appointment $appointment): string
    {
        return $appointment->date->format('d/m/Y').' '.substr((string) $appointment->start_time, 0, 5);
    }

    private function send(Appointment $appointment, int $barberId, string $type, string $subject, string $body): void
    {
        if ($barberId <= 0 || $appointment->date->lt(Carbon::today())) {
            return;
        }

        $user = User::where('barber_id', $barberId)->first();
        if (! $user || ! ($user->barber_alerts ?? true)) {
            return;
        }
        // El cambio lo hizo el mismo barbero: no hace falta avisarle.
        if (auth('sanctum')->id() === $user->id) {
            return;
        }

        $this->notifications->log([
            'user_id' => $user->id,
            'type' => $type,
            ...NotificationLogService::customerTarget($user->email, $user->phone),
            'subject' => $subject.' · '.$appointment->code,
            'body' => $body,
            'related_type' => 'appointment',
            'related_id' => $appointment->id,
            'meta' => ['code' => $appointment->code, 'barber_id' => $barberId],
        ]);
    }
}
