<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\AppointmentExtra;
use App\Models\LoyaltyTransaction;
use App\Models\Service;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

/**
 * El cliente cambia de servicio o agrega otro ya en la barbería, con el visto bueno del barbero.
 *
 * appointments.price_cents queda con el total (servicio + extras), así caja, comisiones y
 * reportes no cambian; los puntos se calculan sobre ese total. Cada ajuste queda en la bitácora.
 * Se llama dentro de la transacción del check-in, con el turno bloqueado.
 */
class AppointmentAdjustService
{
    /** Tope de extras por turno (evita errores de carga). */
    public const MAX_EXTRAS = 6;

    public function __construct(private LoyaltyService $loyalty, private AuditService $audit)
    {
    }

    /**
     * Antes de validar: cambia el servicio principal y/o agrega extras.
     * Devuelve true si cambió algo.
     */
    public function adjustBeforeCheckin(Appointment $appointment, ?int $serviceId, array $extraIds, User $by): bool
    {
        $newService = $serviceId && $serviceId !== (int) $appointment->service_id ? $this->activeServices([$serviceId])->first() : null;
        $extras = $this->activeServices($extraIds, keepDuplicates: true);

        if (! $newService && $extras->isEmpty()) {
            return false;
        }

        $before = $this->snapshot($appointment);
        $this->apply($appointment, $newService, $extras, $by);
        $appointment->points_expected = $this->loyalty->pointsFor((int) $appointment->price_cents);
        $appointment->save();

        $this->log($by, 'appointment.service_adjusted', $appointment, $before);

        return true;
    }

    /**
     * Después de validar (solo el mismo día): agrega extras y le suma al cliente los puntos de diferencia.
     * Devuelve los puntos sumados.
     */
    public function addExtrasAfterCheckin(Appointment $appointment, array $extraIds, User $by): int
    {
        if ($appointment->status !== Appointment::STATUS_COMPLETED) {
            throw ValidationException::withMessages(['code' => 'Ese turno todavía no fue validado.']);
        }
        if (! $appointment->date->isToday()) {
            throw ValidationException::withMessages(['code' => 'Solo se pueden agregar servicios el mismo día del turno.']);
        }
        if ($appointment->customer_package_id || $appointment->gift_card_id) {
            throw ValidationException::withMessages(['code' => 'Ese turno se cobró con un paquete o tarjeta de regalo: el extra se cobra aparte en Caja.']);
        }

        $extras = $this->activeServices($extraIds, keepDuplicates: true);
        if ($extras->isEmpty()) {
            throw ValidationException::withMessages(['extra_service_ids' => 'Elegí al menos un servicio para agregar.']);
        }

        $before = $this->snapshot($appointment);
        $priceBefore = (int) $appointment->price_cents;
        $this->apply($appointment, null, $extras, $by);
        $appointment->points_expected = $this->loyalty->pointsFor((int) $appointment->price_cents);

        // Si ya estaba cobrado (efectivo, tarjeta o transferencia), el extra se suma al mismo cobro.
        if ($appointment->paid_at && in_array($appointment->payment_method, Appointment::PAYMENT_METHODS, true)) {
            $appointment->paid_cents = (int) $appointment->paid_cents + ((int) $appointment->price_cents - $priceBefore);
        }

        // Solo la diferencia: lo ya acreditado al validar no se vuelve a sumar.
        $diff = $appointment->user_id ? max(0, $appointment->points_expected - (int) $appointment->points_awarded) : 0;
        if ($diff > 0) {
            LoyaltyTransaction::create([
                'user_id' => $appointment->user_id,
                'points' => $diff,
                'reason' => 'Servicio agregado · '.$extras->pluck('name')->implode(', '),
                'appointment_id' => $appointment->id,
            ]);
            $appointment->points_awarded = (int) $appointment->points_awarded + $diff;
        }
        $appointment->save();

        $this->log($by, 'appointment.extras_added', $appointment, $before, ['points_added' => $diff]);

        return $diff;
    }

    /** @return Collection<int, Service> */
    private function activeServices(array $ids, bool $keepDuplicates = false): Collection
    {
        $ids = array_values(array_map('intval', array_filter($ids)));
        if ($ids === []) {
            return collect();
        }
        if (count($ids) > self::MAX_EXTRAS) {
            throw ValidationException::withMessages(['extra_service_ids' => 'Podés agregar hasta '.self::MAX_EXTRAS.' servicios.']);
        }

        $found = Service::whereIn('id', array_unique($ids))->where('is_active', true)->get()->keyBy('id');
        if ($found->count() !== count(array_unique($ids))) {
            throw ValidationException::withMessages(['service_id' => 'Ese servicio no existe o no está disponible.']);
        }

        return collect($keepDuplicates ? $ids : array_unique($ids))->map(fn (int $id) => $found[$id])->values();
    }

    /** Recalcula precio y hora de fin con el servicio principal + todos los extras. */
    private function apply(Appointment $appointment, ?Service $newService, Collection $newExtras, User $by): void
    {
        $existing = $appointment->extras()->get();
        $start = Carbon::parse($appointment->date->toDateString().' '.$appointment->start_time);

        if ($newService) {
            $basePrice = (int) $newService->price_cents;
            $baseMinutes = (int) $newService->duration_min;
            $appointment->service_id = $newService->id;
        } else {
            // El precio y la duración del servicio principal quedan como se reservaron.
            $basePrice = (int) $appointment->price_cents - (int) $existing->sum('price_cents');
            $end = Carbon::parse($appointment->date->toDateString().' '.$appointment->end_time);
            $baseMinutes = (int) $start->diffInMinutes($end) - (int) $existing->sum('duration_min');
        }

        foreach ($newExtras as $service) {
            $appointment->extras()->create([
                'service_id' => $service->id,
                'name' => $service->name,
                'price_cents' => (int) $service->price_cents,
                'duration_min' => (int) $service->duration_min,
                'added_by' => $by->id,
            ]);
        }

        $extrasPrice = (int) $existing->sum('price_cents') + (int) $newExtras->sum('price_cents');
        $extrasMinutes = (int) $existing->sum('duration_min') + (int) $newExtras->sum('duration_min');

        $appointment->price_cents = max(0, $basePrice) + $extrasPrice;
        // Si se pasa de medianoche se deja en 23:59 (la columna es solo hora).
        $end = $start->copy()->addMinutes(max(0, $baseMinutes) + $extrasMinutes);
        $appointment->end_time = $end->isSameDay($start) ? $end->format('H:i:s') : '23:59:00';
        $appointment->unsetRelation('extras');
        $appointment->unsetRelation('service');
    }

    private function snapshot(Appointment $appointment): array
    {
        return [
            'service_id' => (int) $appointment->service_id,
            'service' => $appointment->service?->name,
            'extras' => $appointment->extras()->pluck('name')->all(),
            'price_cents' => (int) $appointment->price_cents,
            'end_time' => substr((string) $appointment->end_time, 0, 5),
            'points_expected' => (int) $appointment->points_expected,
            'points_awarded' => (int) $appointment->points_awarded,
        ];
    }

    private function log(User $by, string $action, Appointment $appointment, array $before, array $meta = []): void
    {
        $appointment->load('service');
        $this->audit->log($by, $action, 'appointment', $appointment->id, $appointment->code, $before, $this->snapshot($appointment), $meta ?: null);
    }
}
