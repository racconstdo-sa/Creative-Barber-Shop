<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\Barber;
use App\Models\Service;
use App\Services\AuditService;
use App\Services\LoyaltyService;
use App\Services\NoShowService;
use App\Services\SlotService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class AppointmentController extends Controller
{
    public function __construct(
        private readonly SlotService $slotService,
        private readonly LoyaltyService $loyaltyService,
        private readonly AuditService $audit,
    ) {}

    public function index(Request $request)
    {
        $validated = $request->validate([
            'date' => ['nullable', 'date_format:Y-m-d'],
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d'],
            'status' => ['nullable', 'in:pending,confirmed,completed,cancelled,no_show'],
            'barber_id' => ['nullable', 'integer', 'exists:barbers,id'],
            'service_id' => ['nullable', 'integer', 'exists:services,id'],
            'q' => ['nullable', 'string', 'max:120'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $query = Appointment::with(['service', 'barber', 'user', 'extras'])
            ->orderByDesc('date')
            ->orderByDesc('start_time')
            // Desempate: dos citas a la misma hora no se repiten ni se saltan entre páginas.
            ->orderByDesc('id');

        if (!empty($validated['date'])) {
            $query->whereDate('date', $validated['date']);
        }
        if (!empty($validated['date_from'])) {
            $query->whereDate('date', '>=', $validated['date_from']);
        }
        if (!empty($validated['date_to'])) {
            $query->whereDate('date', '<=', $validated['date_to']);
        }
        if (!empty($validated['status'])) {
            $query->where('status', $validated['status']);
        }
        if (!empty($validated['barber_id'])) {
            $query->where('barber_id', $validated['barber_id']);
        }
        if (!empty($validated['service_id'])) {
            $query->where('service_id', $validated['service_id']);
        }
        if (!empty($validated['q'])) {
            $q = $validated['q'];
            $query->where(function ($inner) use ($q) {
                $inner->where('code', 'like', "%{$q}%")
                    ->orWhere('customer_name', 'like', "%{$q}%")
                    ->orWhere('customer_phone', 'like', "%{$q}%")
                    ->orWhere('customer_email', 'like', "%{$q}%");
            });
        }

        $perPage = (int) ($validated['per_page'] ?? 30);
        $appointments = $query->paginate($perPage);

        $noShowCounts = app(NoShowService::class)->countsFor(
            $appointments->getCollection()->mapWithKeys(fn (Appointment $a) => [$a->id => [$a->user_id, $a->customer_phone]])->all()
        );
        $appointments->getCollection()->transform(fn (Appointment $appointment) => $this->payload($appointment, $noShowCounts[$appointment->id] ?? 0));

        $barbers = Barber::orderBy('sort')->orderBy('name')->get()->map(fn (Barber $barber) => [
            'id' => $barber->id,
            'name' => $barber->name,
            'slug' => $barber->slug,
            'is_active' => $barber->is_active,
        ])->values();

        $services = Service::orderBy('sort')->orderBy('name')->get()->map(fn (Service $service) => [
            'id' => $service->id,
            'name' => $service->name,
            'slug' => $service->slug,
            'is_active' => $service->is_active,
        ])->values();

        return response()->json([
            'data' => $appointments->items(),
            'meta' => [
                'current_page' => $appointments->currentPage(),
                'last_page' => $appointments->lastPage(),
                'per_page' => $appointments->perPage(),
                'total' => $appointments->total(),
            ],
            'filters' => [
                'barbers' => $barbers,
                'services' => $services,
                'statuses' => [
                    Appointment::STATUS_PENDING,
                    Appointment::STATUS_CONFIRMED,
                    Appointment::STATUS_COMPLETED,
                    Appointment::STATUS_CANCELLED,
                    Appointment::STATUS_NO_SHOW,
                ],
            ],
        ]);
    }

    public function show(Appointment $appointment)
    {
        $appointment->load(['service', 'barber', 'user']);

        return response()->json(['appointment' => $this->payload($appointment)]);
    }

    public function update(Request $request, Appointment $appointment)
    {
        $data = $request->validate([
            'status' => ['sometimes', 'in:pending,confirmed,completed,cancelled,no_show'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:500'],
            'service_id' => ['sometimes', 'integer', 'exists:services,id'],
            'barber_id' => ['sometimes', 'integer', 'exists:barbers,id'],
            'date' => ['sometimes', 'date_format:Y-m-d'],
            'start_time' => ['sometimes', 'date_format:H:i'],
        ]);

        $result = DB::transaction(function () use ($appointment, $data) {
            /** @var Appointment $locked */
            $locked = Appointment::with(['service', 'barber', 'user'])->lockForUpdate()->findOrFail($appointment->id);
            $before = $this->appointmentSnapshot($locked);

            $hasScheduleChange = isset($data['service_id']) || isset($data['barber_id']) || isset($data['date']) || isset($data['start_time']);

            if ($hasScheduleChange) {
                $service = Service::find($data['service_id'] ?? $locked->service_id);
                $barber = Barber::find($data['barber_id'] ?? $locked->barber_id);
                $date = $data['date'] ?? $locked->date?->toDateString();
                $start = $data['start_time'] ?? substr((string) $locked->start_time, 0, 5);

                if (!$service || !$barber) {
                    throw ValidationException::withMessages(['service_id' => 'Servicio o barbero inválido.']);
                }

                // Serializa los cambios de la agenda del barbero (ver AppointmentController::store).
                Barber::whereKey($barber->id)->lockForUpdate()->first();

                if (!$this->slotService->isAvailable($barber, $service, $date, $start, $locked->id)) {
                    throw ValidationException::withMessages(['start_time' => 'Ese horario ya no está disponible.']);
                }

                $locked->service_id = $service->id;
                $locked->barber_id = $barber->id;
                $locked->date = $date;
                $locked->start_time = $start;
                // Los servicios agregados en la silla siguen sumando precio y tiempo.
                $extras = $locked->extras()->get();
                $locked->end_time = $this->slotService->endTime($start, $service->duration_min + (int) $extras->sum('duration_min'));
                $locked->price_cents = $service->price_cents + (int) $extras->sum('price_cents');
                $locked->points_expected = $this->loyaltyService->pointsFor($locked->price_cents);
            }

            if (array_key_exists('notes', $data)) {
                $locked->notes = $data['notes'];
            }

            if (isset($data['status'])) {
                $newStatus = $data['status'];
                $current = $locked->status;

                if ($newStatus === Appointment::STATUS_COMPLETED) {
                    if ($current === Appointment::STATUS_CANCELLED) {
                        throw ValidationException::withMessages(['status' => 'No se puede completar una cita cancelada.']);
                    }
                    $locked->status = Appointment::STATUS_COMPLETED;
                    if (!$locked->checked_in_at) {
                        $locked->checked_in_at = now();
                    }
                } elseif ($newStatus === Appointment::STATUS_NO_SHOW) {
                    if ($current === Appointment::STATUS_COMPLETED) {
                        throw ValidationException::withMessages(['status' => 'No se puede marcar como no asistió una cita ya completada.']);
                    }
                    $locked->status = Appointment::STATUS_NO_SHOW;
                    // Marcada (o confirmada) por el equipo: ahora sí cuenta como falta.
                    $locked->auto_closed = false;
                } elseif ($newStatus === Appointment::STATUS_CANCELLED) {
                    if ($current === Appointment::STATUS_COMPLETED) {
                        throw ValidationException::withMessages(['status' => 'No se puede cancelar una cita ya completada.']);
                    }
                    $locked->status = Appointment::STATUS_CANCELLED;
                    $locked->auto_closed = false;
                } elseif (in_array($newStatus, [Appointment::STATUS_PENDING, Appointment::STATUS_CONFIRMED], true)) {
                    if ($current === Appointment::STATUS_COMPLETED) {
                        throw ValidationException::withMessages(['status' => 'No se puede reabrir una cita ya completada.']);
                    }
                    $locked->status = $newStatus;
                }

                // La marca de "cerrada sola" solo tiene sentido mientras siga como falta.
                if ($locked->status !== Appointment::STATUS_NO_SHOW) {
                    $locked->auto_closed = false;
                }
            }

            $locked->save();

            $awardedNow = 0;
            if ($locked->status === Appointment::STATUS_COMPLETED) {
                $awardedNow = (int) $this->loyaltyService->awardForAppointment($locked);
            }

            $fresh = $locked->fresh(['service', 'barber', 'user']);

            return [
                'appointment' => $fresh,
                'before' => $before,
                'points_awarded' => (int) ($fresh->points_awarded ?? 0),
                'awarded_now' => $awardedNow,
            ];
        });

        if ($result['awarded_now'] > 0) {
            $this->loyaltyService->notifyPointsEarned($result['appointment'], $result['awarded_now']);
        }

        $this->audit->log(
            $request->user(),
            'appointment.updated',
            'appointment',
            $result['appointment']->id,
            $result['appointment']->code,
            $result['before'],
            $this->appointmentSnapshot($result['appointment']),
            ['awarded_now' => $result['awarded_now']],
            $request,
        );

        return response()->json([
            'message' => $result['awarded_now'] > 0
                ? "Cita actualizada. Se acreditaron {$result['awarded_now']} puntos."
                : 'Cita actualizada.',
            'appointment' => $this->payload($result['appointment']),
            'points_awarded' => $result['points_awarded'],
            'awarded_now' => $result['awarded_now'],
        ]);
    }

    private function payload(Appointment $appointment, ?int $noShows = null): array
    {
        return [
            'id' => $appointment->id,
            'code' => $appointment->code,
            'status' => $appointment->status,
            'auto_closed' => (bool) $appointment->auto_closed,
            'walk_in' => (bool) $appointment->walk_in,
            'date' => $appointment->date?->toDateString(),
            'start_time' => substr((string) $appointment->start_time, 0, 5),
            'end_time' => substr((string) $appointment->end_time, 0, 5),
            'price_cents' => $appointment->price_cents,
            'points_awarded' => $appointment->points_awarded,
            'points_expected' => $appointment->points_expected,
            'checked_in_at' => $appointment->checked_in_at?->toIso8601String(),
            'payment_method' => $appointment->payment_method,
            'payment_reference' => $appointment->payment_reference,
            'paid_cents' => $appointment->paid_cents,
            'tip_cents' => (int) $appointment->tip_cents,
            'paid_at' => $appointment->paid_at?->toIso8601String(),
            'customer_name' => $appointment->customer_name,
            'customer_phone' => $appointment->customer_phone,
            'customer_email' => $appointment->customer_email,
            'notes' => $appointment->notes,
            'user_id' => $appointment->user_id,
            'customer_no_shows' => $noShows ?? app(NoShowService::class)->countFor($appointment->user_id, $appointment->customer_phone),
            'service_id' => $appointment->service_id,
            'barber_id' => $appointment->barber_id,
            'service' => $appointment->service?->toPublicArray(),
            'extras' => $appointment->extras->map(fn ($extra) => $extra->toPublicArray())->values()->all(),
            'barber' => $appointment->barber?->toPublicArray(),
            'user' => $appointment->user ? [
                'id' => $appointment->user->id,
                'name' => $appointment->user->name,
                'email' => $appointment->user->email,
                'phone' => $appointment->user->phone,
            ] : null,
        ];
    }

    private function appointmentSnapshot(Appointment $appointment): array
    {
        return [
            'status' => $appointment->status,
            'date' => $appointment->date?->toDateString(),
            'start_time' => substr((string) $appointment->start_time, 0, 5),
            'end_time' => substr((string) $appointment->end_time, 0, 5),
            'service_id' => $appointment->service_id,
            'barber_id' => $appointment->barber_id,
            'price_cents' => $appointment->price_cents,
            'points_expected' => $appointment->points_expected,
            'points_awarded' => $appointment->points_awarded,
            'notes' => $appointment->notes,
        ];
    }
}
