<?php

namespace App\Console\Commands;

use App\Models\Appointment;
use App\Models\NotificationLog;
use App\Services\NotificationLogService;
use Illuminate\Console\Command;

class SendAppointmentReminders extends Command
{
    protected $signature = 'app:send-appointment-reminders {--date= : Fecha objetivo Y-m-d (por defecto mañana)}';
    protected $description = 'Registra recordatorios para citas próximas (log operativo; envío externo se integra después).';

    public function handle(NotificationLogService $notifications): int
    {
        $date = $this->option('date') ?: now()->addDay()->toDateString();

        $appointments = Appointment::with(['service', 'barber'])
            ->booked()
            ->whereDate('date', $date)
            ->get();

        $created = 0;
        foreach ($appointments as $appointment) {
            $already = NotificationLog::where('type', 'appointment.reminder')
                ->where('related_type', 'appointment')
                ->where('related_id', $appointment->id)
                ->exists();
            if ($already) continue;

            $start = substr((string) $appointment->start_time, 0, 5);
            $notifications->log([
                'user_id' => $appointment->user_id,
                'type' => 'appointment.reminder',
                ...NotificationLogService::customerTarget($appointment->customer_email, $appointment->customer_phone),
                'subject' => 'Recordatorio de cita ' . $appointment->code,
                'body' => "Recordatorio: cita {$appointment->code} el {$appointment->date->toDateString()} a las {$start}" . ($appointment->barber ? " con {$appointment->barber->name}" : '') . '.',
                'status' => 'logged',
                'related_type' => 'appointment',
                'related_id' => $appointment->id,
                'meta' => ['code' => $appointment->code, 'date' => $appointment->date->toDateString(), 'start_time' => $start],
            ]);
            $created++;
        }

        $this->info("Recordatorios registrados: {$created}");
        return self::SUCCESS;
    }
}
