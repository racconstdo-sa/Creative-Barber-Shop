<?php

namespace App\Services;

use App\Models\Barber;
use App\Models\Closure;
use App\Models\Service;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;

class SlotService
{
    public function slotsFor(Barber $barber, Service $service, CarbonInterface $date, ?int $excludeAppointmentId = null): array
    {
        $day = Carbon::instance($date);

        $hours = $barber->hoursFor((int) $day->dayOfWeek);
        if ($hours === null || Closure::isClosed($day->toDateString())) {
            return [];
        }

        $blocks = $barber->blocks()
            ->whereDate('date', $day->toDateString())
            ->get(['start_time', 'end_time']);

        if ($blocks->contains(fn ($block) => $block->start_time === null || $block->end_time === null)) {
            return [];
        }

        $open = $day->copy()->setTimeFromTimeString($hours['start']);
        $close = $day->copy()->setTimeFromTimeString($hours['end']);
        // Descansos fijos del día (almuerzo, etc.) se tratan como bloqueos.
        $breaks = collect($hours['breaks'])->map(fn ($b) => (object) ['start_time' => $b['start'].':00', 'end_time' => $b['end'].':00']);
        $blocks = $blocks->toBase()->concat($breaks);

        $booked = $barber->appointments()
            ->whereDate('date', $day->toDateString())
            ->booked()
            ->when($excludeAppointmentId, fn ($query) => $query->where('id', '!=', $excludeAppointmentId))
            ->get(['start_time', 'end_time']);

        $step = (int) config('loyalty.slot_minutes', 30);
        $slots = [];

        $cursor = $open->copy();

        while ($cursor->copy()->addMinutes($service->duration_min)->lte($close)) {
            $end = $cursor->copy()->addMinutes($service->duration_min);
            $slotStart = $cursor->format('H:i:s');
            $slotEnd = $end->format('H:i:s');

            $blocked = $booked->contains(function ($appointment) use ($slotStart, $slotEnd) {
                return $appointment->start_time < $slotEnd
                    && $appointment->end_time > $slotStart;
            });

            $blockedByBarber = ! $blocked && $blocks->contains(function ($block) use ($slotStart, $slotEnd) {
                $start = $block->start_time ? substr((string) $block->start_time, 0, 8) : null;
                $end = $block->end_time ? substr((string) $block->end_time, 0, 8) : null;
                if ($start === null || $end === null) {
                    return true;
                }
                return $start < $slotEnd && $end > $slotStart;
            });

            $lead = (int) config('booking.same_day_lead_minutes', 20);
            $tooSoon = $day->isToday() && $cursor->lte(now()->addMinutes($lead));

            if (! $blocked && ! $blockedByBarber && ! $tooSoon) {
                $slots[] = $cursor->format('H:i');
            }

            $cursor->addMinutes($step);
        }

        return $slots;
    }

    /**
     * Hora de término (H:i:s) de un turno que empieza en $startTime y dura $durationMin.
     */
    public function endTime(string $startTime, int $durationMin): string
    {
        return Carbon::createFromFormat('H:i', substr($startTime, 0, 5))
            ->addMinutes($durationMin)
            ->format('H:i:s');
    }

    public function isAvailable(Barber $barber, Service $service, string $date, string $startTime, ?int $excludeAppointmentId = null): bool
    {
        return in_array(
            substr($startTime, 0, 5),
            $this->slotsFor($barber, $service, Carbon::parse($date), $excludeAppointmentId),
            true,
        );
    }
}
