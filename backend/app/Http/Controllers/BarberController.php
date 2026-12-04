<?php

namespace App\Http\Controllers;

use App\Services\MessageTemplates;
use App\Models\Appointment;
use App\Models\Barber;
use App\Models\Redemption;
use App\Models\Service;
use App\Models\User;
use App\Services\AppointmentAdjustService;
use App\Services\AuditService;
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

        $query = Appointment::with(['service', 'barber', 'extras'])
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

        // Canjes aplicados ese día: los del propio barbero (o todos, si es administración sin barbero).
        $redemptions = Redemption::with(['reward', 'user', 'barber', 'usedBy'])
            ->where('status', 'used')
            ->whereDate('used_at', $date->toDateString())
            ->when($user->barber_id, fn ($q) => $q->where('barber_id', $user->barber_id))
            ->when(! $user->barber_id && ! $user->hasPermission('appointments.manage'), fn ($q) => $q->whereRaw('1 = 0'))
            ->orderBy('used_at')
            ->get();

        return response()->json([
            'date' => $date->toDateString(),
            'barber' => $user->barber?->only(['id', 'name', 'slug']),
            'redemptions' => $redemptions->map(fn (Redemption $r) => $r->toStaffArray())->values(),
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

    public function checkin(Request $request, LoyaltyService $loyalty, CashService $cash, AppointmentAdjustService $adjust)
    {
        $data = $request->validate([
            'code' => ['required', 'string', 'max:20'],
            // Ajuste en la silla: otro servicio principal y/o servicios agregados.
            'service_id' => ['nullable', 'integer'],
            'extra_service_ids' => ['nullable', 'array', 'max:'.AppointmentAdjustService::MAX_EXTRAS],
            'extra_service_ids.*' => ['integer'],
            // Al validar se elige siempre el cobro; tarjeta y transferencia llevan el N.º de comprobante.
            'payment_method' => ['required', 'string', 'in:'.implode(',', [...Appointment::PAYMENT_METHODS, ...Appointment::PREPAID_METHODS])],
            'payment_reference' => ['nullable', 'string', 'max:60'],
            'gift_code' => ['nullable', 'string', 'max:20'],
            'paid_cents' => ['nullable', 'integer', 'min:0', 'max:10000000'],
            'tip_cents' => ['nullable', 'integer', 'min:0', 'max:10000000'],
        ]);

        $result = DB::transaction(function () use ($data, $request, $loyalty, $cash, $adjust) {
            $appointment = $this->findForBarber($data['code'], $request->user(), lock: true);

            if ($appointment->status === Appointment::STATUS_COMPLETED) {
                throw ValidationException::withMessages(['code' => 'Ese turno ya fue validado.']);
            }

            // El cliente cambió de servicio o agregó otro en la silla (lo autoriza el barbero al validar).
            $adjust->adjustBeforeCheckin(
                $appointment,
                isset($data['service_id']) ? (int) $data['service_id'] : null,
                $data['extra_service_ids'] ?? [],
                $request->user(),
            );

            $appointment->update([
                'status' => Appointment::STATUS_COMPLETED,
                'checked_in_at' => now(),
            ]);

            $points = $loyalty->awardForAppointment($appointment);
            $appointment->refresh()->load(['service', 'barber', 'user']);

            // El cobro es obligatorio al validar.
            $cash->recordPayment(
                $appointment,
                $data['payment_method'],
                isset($data['paid_cents']) ? (int) $data['paid_cents'] : null,
                (int) ($data['tip_cents'] ?? 0),
                $request->user(),
                $data['gift_code'] ?? null,
                $data['payment_reference'] ?? null,
            );

            return [$appointment, $points];
        });

        [$appointment, $points] = $result;

        // Con puntos sale un solo mensaje (puntos y saldo); sin puntos, el de cita validada.
        $loyalty->notifyPointsEarned($appointment, $points) || app(NotificationLogService::class)->log([
            'user_id' => $appointment->user_id,
            'type' => 'appointment.checked_in',
            ...NotificationLogService::customerTarget($appointment->customer_email, $appointment->customer_phone),
            'subject' => 'Cita validada ' . $appointment->code,
            'template' => ['appointment.checked_in', MessageTemplates::appointmentVars($appointment) + ['puntos' => $points > 0 ? (string) $points : '']],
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

    /**
     * Turno de hoy que el barbero puede validar o ajustar: el panel lo muestra antes de validar
     * para confirmar el servicio (o cambiarlo / agregar otro) con el cliente en la silla.
     */
    public function lookup(Request $request, string $code, LoyaltyService $loyalty)
    {
        $appointment = $this->findForBarber($code, $request->user());

        $next = Appointment::where('barber_id', $appointment->barber_id)
            ->whereDate('date', $appointment->date->toDateString())
            ->whereKeyNot($appointment->id)
            ->booked()
            ->where('start_time', '>=', $appointment->start_time)
            ->orderBy('start_time')
            ->first(['start_time', 'customer_name']);

        return response()->json([
            'appointment' => $appointment->toPublicArray(),
            'customer_has_account' => (bool) $appointment->user_id,
            // Lo que se puede hacer: validar (con ajuste) o, ya validado hoy, agregar servicios.
            'action' => $appointment->status === Appointment::STATUS_COMPLETED ? 'add_extras' : 'checkin',
            'points_per_quetzal' => $loyalty->pointsFor(100),
            'next_appointment' => $next ? [
                'start_time' => substr((string) $next->start_time, 0, 5),
                'customer_name' => $next->customer_name,
            ] : null,
            'services' => $this->panelServices(),
        ]);
    }

    /** Servicios activos para elegir en el panel (cambiar, agregar o registrar sin cita). */
    private function panelServices()
    {
        return Service::where('is_active', true)->orderBy('sort')->orderBy('name')->get()
            ->map(fn (Service $s) => ['id' => $s->id, 'name' => $s->name, 'price_cents' => $s->price_cents, 'duration_min' => $s->duration_min])
            ->values();
    }

    /** Cliente por su QR de identificación (PREFIJO-C-XXXXXXXX). */
    private function clientByCode(string $code): User
    {
        $client = User::where('member_code', strtoupper(trim($code)))->where('role', User::ROLE_CLIENT)->first();
        if (! $client) {
            abort(404, 'No encontramos ese cliente. Revisá el QR.');
        }

        return $client;
    }

    /**
     * QR de cliente escaneado (llega sin cita): datos del cliente, servicios para elegir y,
     * si tiene una cita hoy, se avisa para validar esa en vez de registrar otra.
     */
    public function client(Request $request, string $code, LoyaltyService $loyalty)
    {
        $actor = $request->user();
        if (! $actor->barber_id && ! $actor->hasPermission('appointments.manage')) {
            abort(403, 'Tu cuenta no tiene un barbero asignado. Pedile a administración que la vincule.');
        }
        $client = $this->clientByCode($code);

        $today = Appointment::with(['service', 'barber'])
            ->where('user_id', $client->id)
            ->whereDate('date', Carbon::today()->toDateString())
            ->booked()
            ->when($actor->barber_id, fn ($q) => $q->where('barber_id', $actor->barber_id))
            ->orderBy('start_time')
            ->first();

        return response()->json([
            'client' => [
                'name' => $client->name,
                'phone' => $client->phone,
                'member_code' => $client->member_code,
                'points' => $client->pointsBalance(),
            ],
            'today_appointment' => $today ? [
                'code' => $today->code,
                'start_time' => substr((string) $today->start_time, 0, 5),
                'service' => $today->service?->name,
                'barber' => $today->barber?->name,
            ] : null,
            'points_per_quetzal' => $loyalty->pointsFor(100),
            'services' => $this->panelServices(),
            // Administración sin barbero propio elige quién lo atendió.
            'barbers' => $actor->barber_id ? [] : Barber::where('is_active', true)->orderBy('name')->get(['id', 'name']),
        ]);
    }

    /** Registrar un servicio sin cita con el QR del cliente: queda completado y suma los puntos. */
    public function walkIn(Request $request, LoyaltyService $loyalty, CashService $cash, AppointmentAdjustService $adjust, AuditService $audit)
    {
        $actor = $request->user();
        $data = $request->validate([
            'member_code' => ['required', 'string', 'max:20'],
            'service_id' => ['required', 'integer'],
            'extra_service_ids' => ['nullable', 'array', 'max:'.AppointmentAdjustService::MAX_EXTRAS],
            'extra_service_ids.*' => ['integer'],
            'barber_id' => ['nullable', 'integer'],
            // Al validar se elige siempre el cobro; tarjeta y transferencia llevan el N.º de comprobante.
            'payment_method' => ['required', 'string', 'in:'.implode(',', [...Appointment::PAYMENT_METHODS, ...Appointment::PREPAID_METHODS])],
            'payment_reference' => ['nullable', 'string', 'max:60'],
            'gift_code' => ['nullable', 'string', 'max:20'],
            'paid_cents' => ['nullable', 'integer', 'min:0', 'max:10000000'],
            'tip_cents' => ['nullable', 'integer', 'min:0', 'max:10000000'],
        ]);

        if ($actor->barber_id) {
            $barberId = (int) $actor->barber_id;
        } elseif ($actor->hasPermission('appointments.manage')) {
            $barberId = (int) ($data['barber_id'] ?? 0);
            if (! $barberId || ! Barber::whereKey($barberId)->where('is_active', true)->exists()) {
                throw ValidationException::withMessages(['barber_id' => 'Elegí qué barbero atendió al cliente.']);
            }
        } else {
            abort(403, 'Tu cuenta no tiene un barbero asignado. Pedile a administración que la vincule.');
        }

        $service = Service::whereKey($data['service_id'])->where('is_active', true)->first();
        if (! $service) {
            throw ValidationException::withMessages(['service_id' => 'Ese servicio no existe o no está disponible.']);
        }

        [$appointment, $points] = DB::transaction(function () use ($data, $actor, $barberId, $service, $loyalty, $cash, $adjust) {
            $client = $this->clientByCode($data['member_code']);
            // Serializa por cliente: dos escaneos seguidos no registran el servicio dos veces.
            User::whereKey($client->id)->lockForUpdate()->first();
            $recent = Appointment::where('user_id', $client->id)
                ->where('walk_in', true)
                ->where('barber_id', $barberId)
                ->where('created_at', '>=', now()->subMinutes(2))
                ->exists();
            if ($recent) {
                throw ValidationException::withMessages(['member_code' => 'Ya registraste un servicio para este cliente hace un momento.']);
            }

            $start = now()->startOfMinute();
            $end = $start->copy()->addMinutes((int) $service->duration_min);
            $appointment = Appointment::create([
                'user_id' => $client->id,
                'service_id' => $service->id,
                'barber_id' => $barberId,
                'customer_name' => $client->name,
                'customer_phone' => $client->phone ?: '—',
                'customer_email' => $client->email,
                'date' => $start->toDateString(),
                'start_time' => $start->format('H:i:s'),
                'end_time' => $end->isSameDay($start) ? $end->format('H:i:s') : '23:59:00',
                'price_cents' => (int) $service->price_cents,
                'points_expected' => $loyalty->pointsFor((int) $service->price_cents),
                'points_awarded' => 0,
                'status' => Appointment::STATUS_COMPLETED,
                'walk_in' => true,
                'checked_in_at' => now(),
                'notes' => 'Sin cita · registrado con el QR del cliente',
            ]);

            if (! empty($data['extra_service_ids'])) {
                $adjust->adjustBeforeCheckin($appointment, null, $data['extra_service_ids'], $actor);
            }

            $points = $loyalty->awardForAppointment($appointment);
            $appointment->refresh()->load(['service', 'barber', 'user']);

            // El cobro es obligatorio al validar.
            $cash->recordPayment(
                $appointment,
                $data['payment_method'],
                isset($data['paid_cents']) ? (int) $data['paid_cents'] : null,
                (int) ($data['tip_cents'] ?? 0),
                $actor,
                $data['gift_code'] ?? null,
                $data['payment_reference'] ?? null,
            );

            return [$appointment, $points];
        });

        $loyalty->notifyPointsEarned($appointment, $points);

        $audit->log($actor, 'appointment.walk_in', 'appointment', $appointment->id, $appointment->code, null, [
            'client' => $appointment->customer_name,
            'service' => $appointment->service?->name,
            'extras' => $appointment->extras->pluck('name')->all(),
            'price_cents' => (int) $appointment->price_cents,
            'points_awarded' => $points,
        ], null, $request);

        return response()->json([
            'message' => "Servicio registrado. +{$points} puntos para {$appointment->customer_name}.",
            'appointment' => $appointment->toPublicArray(),
            'points_awarded' => $points,
            'balance' => $appointment->user?->pointsBalance(),
        ], 201);
    }

    /** Ya validado (mismo día): agregar servicios y sumar los puntos de diferencia. */
    public function addExtras(Request $request, string $code, AppointmentAdjustService $adjust)
    {
        $data = $request->validate([
            'extra_service_ids' => ['required', 'array', 'min:1', 'max:'.AppointmentAdjustService::MAX_EXTRAS],
            'extra_service_ids.*' => ['integer'],
        ]);

        [$appointment, $points] = DB::transaction(function () use ($request, $code, $data, $adjust) {
            $appointment = $this->findForBarber($code, $request->user(), lock: true);
            $points = $adjust->addExtrasAfterCheckin($appointment, $data['extra_service_ids'], $request->user());

            return [$appointment->refresh()->load(['service', 'barber', 'user']), $points];
        });

        $message = $points > 0
            ? "Servicio agregado. +{$points} puntos para {$appointment->user->name}."
            : ($appointment->user_id ? 'Servicio agregado.' : 'Servicio agregado. El cliente no tiene cuenta, no suma puntos.');
        if ($appointment->paid_at) {
            $labels = ['cash' => 'efectivo', 'card' => 'tarjeta', 'transfer' => 'transferencia'];
            $message .= isset($labels[$appointment->payment_method])
                ? ' El cobro en '.$labels[$appointment->payment_method].' quedó en Q'.number_format($appointment->paid_cents / 100, 2).'.'
                : ' El extra se cobra aparte en Caja.';
        }

        return response()->json([
            'message' => $message,
            'appointment' => $appointment->toPublicArray(),
            'points_added' => $points,
            'balance' => $appointment->user?->pointsBalance(),
        ]);
    }

    /** Busca el turno por código y verifica que sea de hoy y de este barbero (o que sea admin). */
    private function findForBarber(string $code, User $actor, bool $lock = false): Appointment
    {
        $appointment = Appointment::with(['service', 'barber', 'user'])
            ->where('code', strtoupper(trim($code)))
            ->when($lock, fn ($query) => $query->lockForUpdate())
            ->first();

        if (! $appointment) {
            abort(404, 'No encontramos ese código. Revisá el QR.');
        }
        if ($appointment->status === Appointment::STATUS_CANCELLED) {
            throw ValidationException::withMessages(['code' => 'Ese turno está cancelado.']);
        }
        if (! $appointment->date->isToday()) {
            throw ValidationException::withMessages(['code' => 'Ese turno no es de hoy.']);
        }
        if ($actor->barber_id && $actor->barber_id !== $appointment->barber_id) {
            abort(403, 'Ese turno es de otro barbero.');
        }
        if (! $actor->barber_id && ! $actor->hasPermission('appointments.manage')) {
            abort(403, 'Tu cuenta no tiene un barbero asignado. Pedile a administración que la vincule.');
        }

        return $appointment;
    }

    public function redeem(Request $request, AuditService $audit)
    {
        $data = $request->validate([
            'code' => ['required', 'string', 'max:20'],
        ]);
        $actor = $request->user();

        $redemption = DB::transaction(function () use ($data, $actor) {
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

            // Queda registrado quién lo escaneó y qué barbero entregó el premio.
            $redemption->update([
                'status' => 'used',
                'used_at' => now(),
                'used_by' => $actor->id,
                'barber_id' => $actor->barber_id,
            ]);

            return $redemption->load(['reward', 'user', 'barber', 'usedBy']);
        });

        if (! $redemption) {
            throw ValidationException::withMessages(['code' => 'Ese canje ya venció.']);
        }

        $audit->log($actor, 'redemption.used', 'redemption', $redemption->id, $redemption->code, null, $redemption->toStaffArray(), null, $request);

        return response()->json([
            'message' => 'Canje aplicado: '.$redemption->reward?->name.($redemption->user ? ' para '.$redemption->user->name : '').'.',
            'redemption' => $redemption->toPublicArray(),
        ]);
    }
}
