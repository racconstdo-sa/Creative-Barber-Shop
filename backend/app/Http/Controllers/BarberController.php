<?php

namespace App\Http\Controllers;

use App\Models\Appointment;
use App\Models\Redemption;
use App\Services\CashService;
use App\Services\LoyaltyService;
use App\Services\NoShowService;
use App\Services\NotificationLogService;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class BarberController extends Controller
{
    public function agenda(Request $request, NoShowService $noShows)
    {
        $data = $request->validate([
            'date' => ['nullable', 'date_format:Y-m-d'],
        ]);

        $user = $request->user();
        $date = Carbon::parse($data['date'] ?? Carbon::today()->toDateString());

        $query = Appointment::with(['service', 'barber'])
            ->whereDate('date', $date->toDateString());

        if ($user->barber_id) {
            $query->where('barber_id', $user->barber_id);
        } elseif (! $user->hasPermission('appointments.manage')) {
            // Una cuenta de barbero sin barbero asignado no ve la agenda de todos.
            $query->whereRaw('1 = 0');
        }

        $appointments = $query->orderBy('start_time')->get();
        $noShowCounts = $noShows->countsFor(
            $appointments->mapWithKeys(fn (Appointment $a) => [$a->id => [$a->user_id, $a->customer_phone]])->all()
        );

        return response()->json([
            'date' => $date->toDateString(),
            'barber' => $user->barber?->only(['id', 'name', 'slug']),
            'appointments' => $appointments->map(fn (Appointment $appointment) => $appointment->toPublicArray() + [
                'customer_no_shows' => $noShowCounts[$appointment->id] ?? 0,
            ])->values(),
            'summary' => [
                'total' => $appointments->count(),
                'completed' => $appointments->where('status', 'completed')->count(),
                'pending' => $appointments->whereIn('status', ['pending', 'confirmed'])->count(),
                'revenue_cents' => $appointments->where('status', 'completed')->sum('price_cents'),
                'paid_cents' => (int) $appointments->whereNotNull('paid_at')->sum('paid_cents'),
                'tips_cents' => (int) $appointments->whereNotNull('paid_at')->sum('tip_cents'),
                'unpaid' => $appointments->where('status', 'completed')->whereNull('paid_at')->count(),
            ],
        ]);
    }

    public function checkin(Request $request, LoyaltyService $loyalty, CashService $cash)
    {
        $data = $request->validate([
            'code' => ['required', 'string', 'max:20'],
            // Cobro opcional al validar (si no, se registra después desde Admin > Citas o Caja).
            'payment_method' => ['nullable', 'string', 'in:'.implode(',', [...Appointment::PAYMENT_METHODS, ...Appointment::PREPAID_METHODS])],
            'gift_code' => ['nullable', 'string', 'max:20'],
            'paid_cents' => ['nullable', 'integer', 'min:0', 'max:10000000'],
            'tip_cents' => ['nullable', 'integer', 'min:0', 'max:10000000'],
        ]);

        $result = DB::transaction(function () use ($data, $request, $loyalty, $cash) {
            $appointment = Appointment::with(['service', 'barber', 'user'])
                ->where('code', strtoupper(trim($data['code'])))
                ->lockForUpdate()
                ->first();

            if (! $appointment) {
                abort(404, 'No encontramos ese código. Revisá el QR.');
            }

            if ($appointment->status === Appointment::STATUS_COMPLETED) {
                throw ValidationException::withMessages(['code' => 'Ese turno ya fue validado.']);
            }

            if ($appointment->status === Appointment::STATUS_CANCELLED) {
                throw ValidationException::withMessages(['code' => 'Ese turno está cancelado.']);
            }

            if (! $appointment->date->isToday()) {
                throw ValidationException::withMessages(['code' => 'Ese turno no es de hoy.']);
            }

            $actor = $request->user();
            if ($actor->barber_id && $actor->barber_id !== $appointment->barber_id) {
                abort(403, 'Ese turno es de otro barbero.');
            }
            if (! $actor->barber_id && ! $actor->hasPermission('appointments.manage')) {
                abort(403, 'Tu cuenta no tiene un barbero asignado. Pedile a administración que la vincule.');
            }

            $appointment->update([
                'status' => Appointment::STATUS_COMPLETED,
                'checked_in_at' => now(),
            ]);

            $points = $loyalty->awardForAppointment($appointment);
            $appointment->refresh()->load(['service', 'barber', 'user']);

            if (! empty($data['payment_method'])) {
                $cash->recordPayment(
                    $appointment,
                    $data['payment_method'],
                    isset($data['paid_cents']) ? (int) $data['paid_cents'] : null,
                    (int) ($data['tip_cents'] ?? 0),
                    $request->user(),
                    $data['gift_code'] ?? null,
                );
            }

            return [$appointment, $points];
        });

        [$appointment, $points] = $result;

        app(NotificationLogService::class)->log([
            'user_id' => $appointment->user_id,
            'type' => 'appointment.checked_in',
            ...NotificationLogService::customerTarget($appointment->customer_email, $appointment->customer_phone),
            'subject' => 'Cita validada ' . $appointment->code,
            'body' => "La cita {$appointment->code} fue validada en el panel." . ($points > 0 ? " Se acreditaron {$points} puntos." : ''),
            'related_type' => 'appointment',
            'related_id' => $appointment->id,
            'meta' => ['code' => $appointment->code, 'points_awarded' => $points],
        ]);

        return response()->json([
            'message' => $points > 0
                ? "Validado. +{$points} puntos para {$appointment->user->name}."
                : 'Validado. El cliente no tiene cuenta, no se acreditaron puntos.',
            'appointment' => $appointment->toPublicArray(),
            'points_awarded' => $points,
            'balance' => $appointment->user?->pointsBalance(),
        ]);
    }

    public function redeem(Request $request)
    {
        $data = $request->validate([
            'code' => ['required', 'string', 'max:20'],
        ]);

        $redemption = DB::transaction(function () use ($data) {
            $redemption = Redemption::with(['reward', 'user'])
                ->where('code', strtoupper(trim($data['code'])))
                ->lockForUpdate()
                ->first();

            if (! $redemption) {
                abort(404, 'No encontramos ese canje.');
            }

            if ($redemption->status !== 'pending') {
                throw ValidationException::withMessages(['code' => 'Ese canje ya fue usado o venció.']);
            }

            if ($redemption->expires_at && $redemption->expires_at->isPast()) {
                // Se persiste el vencimiento y se informa después del commit:
                // lanzar la excepción acá revertiría el cambio de estado.
                $redemption->update(['status' => 'expired']);

                return null;
            }

            $redemption->update(['status' => 'used', 'used_at' => now()]);

            return $redemption->load(['reward', 'user']);
        });

        if (! $redemption) {
            throw ValidationException::withMessages(['code' => 'Ese canje ya venció.']);
        }

        return response()->json([
            'message' => 'Canje aplicado: '.$redemption->reward?->name,
            'redemption' => $redemption->toPublicArray(),
        ]);
    }
}
