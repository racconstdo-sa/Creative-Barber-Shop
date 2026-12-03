<?php

namespace App\Services;

use App\Models\Barber;
use App\Models\WaitlistEntry;
use Illuminate\Support\Carbon;

/**
 * Cuando se libera un lugar (cancelación o reprogramación), avisa a quienes estaban
 * en la lista de espera de ese día si ahora hay un horario dentro de su franja.
 * Se avisa a todos los que entran: el primero que reserva se queda con el lugar.
 */
class WaitlistService
{
    public function __construct(
        private readonly SlotService $slots,
        private readonly NotificationLogService $notifications,
    ) {}

    /** @return int avisos enviados */
    public function slotFreed(int $barberId, string $date): int
    {
        $day = Carbon::parse($date)->startOfDay();
        if ($day->lt(Carbon::today())) {
            return 0;
        }

        $entries = WaitlistEntry::with(['service', 'barber'])
            ->where('status', WaitlistEntry::STATUS_WAITING)
            ->whereDate('date', $day->toDateString())
            ->where(fn ($q) => $q->whereNull('barber_id')->orWhere('barber_id', $barberId))
            ->orderBy('id')
            ->get();

        $site = rtrim((string) config('app.frontend_url'), '/');
        $sent = 0;

        foreach ($entries as $entry) {
            $barbers = $entry->barber_id
                ? collect([$entry->barber])->filter()
                : Barber::where('is_active', true)->orderBy('sort')->get();

            $match = null;
            foreach ($barbers as $barber) {
                if (! $barber->is_active || ! $entry->service?->is_active) {
                    continue;
                }
                $times = array_values(array_filter(
                    $this->slots->slotsFor($barber, $entry->service, $day),
                    fn ($time) => $this->inWindow($time, $entry),
                ));
                if ($times) {
                    $match = [$barber, $times[0]];
                    break;
                }
            }

            if (! $match) {
                continue;
            }

            [$barber, $time] = $match;
            $link = $site.'/reservar?'.http_build_query([
                'service' => $entry->service->slug,
                'barber' => $barber->slug,
                'date' => $day->toDateString(),
            ]);

            $this->notifications->log([
                'user_id' => $entry->user_id,
                'type' => 'waitlist.slot_available',
                ...NotificationLogService::customerTarget($entry->customer_email, $entry->customer_phone),
                'subject' => 'Se liberó un lugar el '.$day->format('d/m/Y'),
                'template' => ['waitlist.slot_available', [
                    'nombre' => MessageTemplates::firstName($entry->customer_name), 'cliente' => (string) $entry->customer_name,
                    'servicio' => (string) $entry->service->name, 'fecha' => $day->format('d/m/Y'), 'hora' => (string) $time,
                    'barbero' => (string) $barber->name, 'enlace' => $link,
                ]],
                'related_type' => 'waitlist',
                'related_id' => $entry->id,
                'meta' => ['link' => $link, 'time' => $time, 'barber_id' => $barber->id],
            ]);

            $entry->forceFill(['status' => WaitlistEntry::STATUS_NOTIFIED, 'notified_at' => now()])->save();
            $sent++;
        }

        return $sent;
    }

    private function inWindow(string $time, WaitlistEntry $entry): bool
    {
        $from = $entry->time_from ? substr((string) $entry->time_from, 0, 5) : null;
        $to = $entry->time_to ? substr((string) $entry->time_to, 0, 5) : null;

        return (! $from || $time >= $from) && (! $to || $time <= $to);
    }
}
