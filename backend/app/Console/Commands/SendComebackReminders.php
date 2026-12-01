<?php

namespace App\Console\Commands;

use App\Models\Appointment;
use App\Models\NotificationLog;
use App\Models\Setting;
use App\Models\User;
use App\Services\NotificationLogService;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;

/**
 * "Ya te toca": a los N días del último corte completado, invita al cliente a
 * volver con un enlace para reservar con el mismo barbero y servicio.
 * Solo clientes con cuenta que no apagaron el aviso y sin turno próximo.
 */
class SendComebackReminders extends Command
{
    protected $signature = 'app:send-comeback-reminders';

    protected $description = 'Avisa a los clientes que ya pasó el tiempo habitual desde su último corte.';

    // Clientes cuyo último corte es más viejo que esto no se contactan (evita
    // escribirle a todo el historial la primera vez que se activa).
    private const MAX_EXTRA_DAYS = 30;

    public function handle(NotificationLogService $notifications): int
    {
        $days = Setting::customerRules()['comeback_days'];
        if ($days <= 0) {
            $this->info('Recordatorio "ya te toca" apagado.');

            return self::SUCCESS;
        }

        $dueBefore = Carbon::today()->subDays($days)->toDateString();
        $oldest = Carbon::today()->subDays($days + self::MAX_EXTRA_DAYS)->toDateString();
        $site = rtrim((string) config('app.frontend_url'), '/');
        $sent = 0;

        $users = User::where('role', User::ROLE_CLIENT)
            ->where('comeback_reminders', true)
            ->whereHas('appointments', fn ($q) => $q->where('status', Appointment::STATUS_COMPLETED))
            ->get();

        foreach ($users as $user) {
            $last = $user->appointments()
                ->with(['service', 'barber'])
                ->where('status', Appointment::STATUS_COMPLETED)
                ->orderByDesc('date')
                ->first();

            $lastDate = $last?->date?->toDateString();
            if (! $lastDate || $lastDate > $dueBefore || $lastDate < $oldest) {
                continue;
            }

            $hasUpcoming = $user->appointments()
                ->booked()
                ->whereDate('date', '>=', Carbon::today()->toDateString())
                ->exists();
            if ($hasUpcoming) {
                continue;
            }

            // Un solo aviso por cada último corte.
            $already = NotificationLog::where('type', 'appointment.comeback')
                ->where('user_id', $user->id)
                ->where('related_type', 'appointment')
                ->where('related_id', $last->id)
                ->exists();
            if ($already) {
                continue;
            }

            $query = array_filter([
                'service' => $last->service?->is_active ? $last->service->slug : null,
                'barber' => $last->barber?->is_active ? $last->barber->slug : null,
            ]);
            $link = $site.'/reservar'.($query ? '?'.http_build_query($query) : '');
            $who = $last->barber?->name ? " con {$last->barber->name}" : '';
            $firstName = trim(explode(' ', (string) $user->name)[0]);

            $notifications->log([
                'user_id' => $user->id,
                'type' => 'appointment.comeback',
                ...NotificationLogService::customerTarget($user->email, $user->phone),
                'subject' => '¿Repetimos? Ya te toca el corte',
                'body' => "Hola {$firstName}, ya pasaron {$days} días desde tu último corte. Reservá tu próxima cita{$who}: {$link}\n\nSi no querés recibir este aviso, apagalo en Mi cuenta.",
                'related_type' => 'appointment',
                'related_id' => $last->id,
                'meta' => ['last_date' => $lastDate, 'link' => $link],
            ]);
            $sent++;
        }

        $this->info("Recordatorios \"ya te toca\": {$sent}");

        return self::SUCCESS;
    }
}
