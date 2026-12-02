<?php

namespace App\Http\Controllers;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\Service;
use App\Services\LoyaltyService;
use App\Services\NoShowService;
use App\Services\NotificationLogService;
use App\Services\SlotService;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class AppointmentController extends Controller
{
    public function store(Request $request, SlotService $slots, LoyaltyService $loyalty, NoShowService $noShows)
    {
        // Reservar en línea pide cuenta: así cada turno queda a nombre de alguien y
        // el QR del check-in le suma los puntos. El equipo reserva con su propia sesión.
        $actor = auth('sanctum')->user();
        if (! $actor) {
            return response()->json([
                'message' => 'Para reservar entrá con tu cuenta o creá una. Así tu corte suma puntos.',
                'code' => 'login_required',
            ], 401);
        }

        $data = $request->validate([
            'service_id' => ['required', 'integer', 'exists:services,id'],
            'barber_id' => ['required', 'integer', 'exists:barbers,id'],
            'date' => ['required', 'date_format:Y-m-d', 'after_or_equal:today', 'before_or_equal:+1 year'],
            'start_time' => ['required', 'date_format:H:i'],
            'customer_name' => ['required', 'string', 'max:120'],
            'customer_phone' => ['required', 'string', 'max:30'],
            'customer_email' => ['nullable', 'email', 'max:190'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        // Faltas reiteradas: la reserva en línea se bloquea y el cliente tiene que
        // escribirnos. El equipo (permiso appointments.manage) puede reservar igual.
        if (! $actor?->hasPermission('appointments.manage')
            && $noShows->isBlocked($actor?->id, $data['customer_phone'])) {
            throw ValidationException::withMessages([
                'customer_phone' => 'Tenés varias citas recientes a las que no llegaste, así que no podemos reservarte en línea. Escribinos por WhatsApp y te agendamos.',
            ]);
        }

        $service = Service::where('is_active', true)->findOrFail($data['service_id']);
        $barber = Barber::where('is_active', true)->findOrFail($data['barber_id']);

        if (! $slots->isAvailable($barber, $service, $data['date'], $data['start_time'])) {
            throw ValidationException::withMessages([
                'start_time' => 'Ese horario acaba de ocuparse. Elegí otro, porfa.',
            ]);
        }

        $start = Carbon::createFromFormat('Y-m-d H:i', $data['date'].' '.$data['start_time']);
        $end = $start->copy()->addMinutes($service->duration_min);

        $pointsExpected = $loyalty->pointsFor((int) $service->price_cents);

        // Seña en línea: solo para reservas de clientes (el equipo reserva sin seña).
        $depositCents = $actor?->hasPermission('appointments.manage') ? 0 : app(\App\Services\DepositService::class)->requiredCents();
        $depositCents = min($depositCents, (int) $service->price_cents);

        // Quién suma los puntos: el cliente que reserva para sí mismo o, si reserva alguien del
        // equipo, la cuenta del cliente con ese correo o teléfono (si no tiene cuenta, nadie).
        $owner = $actor->isStaff() ? \App\Models\User::clientFor($data['customer_email'] ?? null, $data['customer_phone']) : $actor;

        $appointment = DB::transaction(function () use ($data, $service, $barber, $start, $end, $pointsExpected, $depositCents, $owner) {
            // Bloquear la fila del barbero serializa las reservas de su agenda: dos
            // pedidos simultáneos por el mismo hueco no pueden pasar los dos.
            Barber::whereKey($barber->id)->lockForUpdate()->first();

            $taken = Appointment::where('barber_id', $barber->id)
                ->whereDate('date', $data['date'])
                ->booked()
                ->where('start_time', '<', $end->format('H:i:s'))
                ->where('end_time', '>', $start->format('H:i:s'))
                ->lockForUpdate()
                ->exists();

            if ($taken) {
                throw ValidationException::withMessages([
                    'start_time' => 'Ese horario acaba de ocuparse. Elegí otro, porfa.',
                ]);
            }

            return Appointment::create([
                'user_id' => $owner?->id,
                'service_id' => $service->id,
                'barber_id' => $barber->id,
                'customer_name' => $data['customer_name'],
                'customer_phone' => $data['customer_phone'],
                'customer_email' => $data['customer_email'] ?? null,
                'date' => $data['date'],
                'start_time' => $start->format('H:i:s'),
                'end_time' => $end->format('H:i:s'),
                'price_cents' => $service->price_cents,
                // Con seña queda "pendiente" (apartado) hasta que Recurrente confirma el pago.
                'status' => $depositCents > 0 ? Appointment::STATUS_PENDING : Appointment::STATUS_CONFIRMED,
                'deposit_cents' => $depositCents,
                'deposit_status' => $depositCents > 0 ? 'pending' : null,
                'points_awarded' => 0,
                'points_expected' => $pointsExpected,
                'notes' => $data['notes'] ?? null,
            ]);
        });

        $appointment->load(['service', 'barber']);

        if ($depositCents > 0) {
            try {
                $checkoutUrl = app(\App\Services\DepositService::class)->start($appointment);
            } catch (\Throwable $e) {
                report($e);
                // Sin checkout no se puede pagar: se libera el lugar enseguida.
                $appointment->update(['status' => Appointment::STATUS_CANCELLED, 'deposit_status' => 'expired']);

                return response()->json(['message' => 'No pudimos iniciar el pago en línea. Probá de nuevo en un momento o escribinos por WhatsApp.'], 503);
            }

            return response()->json([
                'message' => 'Tu lugar quedó apartado. Pagá la seña para confirmarlo.',
                'appointment' => $appointment->toPublicArray(),
                'points_to_earn' => $pointsExpected,
                'manage_url' => $appointment->manageUrl(),
                'manage_token' => $appointment->manage_token,
                'deposit' => [
                    'amount_cents' => $depositCents,
                    'checkout_url' => $checkoutUrl,
                    'hold_minutes' => (int) config('services.recurrente.hold_minutes', 30),
                ],
            ], 201);
        }

        app(NotificationLogService::class)->log([
            'user_id' => $appointment->user_id,
            'type' => 'appointment.created',
            ...NotificationLogService::customerTarget($appointment->customer_email, $appointment->customer_phone),
            'subject' => 'Cita reservada ' . $appointment->code,
            'body' => "Cita {$appointment->code} para {$appointment->customer_name} el {$appointment->date->toDateString()} ".substr((string) $appointment->start_time, 0, 5).'.'
                ." Para ver, cancelar o agregarla a tu calendario: {$appointment->manageUrl()}",
            'related_type' => 'appointment',
            'related_id' => $appointment->id,
            'meta' => ['code' => $appointment->code, 'status' => $appointment->status],
        ]);

        return response()->json([
            'message' => '¡Listo! Tu silla está reservada.',
            'appointment' => $appointment->toPublicArray(),
            'points_to_earn' => $pointsExpected,
            // Para el equipo: a qué cuenta de cliente quedó vinculado el turno (null = sin cuenta, no suma puntos).
            'customer_account' => $actor->isStaff() ? ($owner ? ['name' => $owner->name, 'email' => $owner->email] : null) : null,
            // Solo se devuelve a quien acaba de reservar.
            'manage_url' => $appointment->manageUrl(),
            'manage_token' => $appointment->manage_token,
        ], 201);
    }

    /** Turno por su enlace privado (para invitados): datos completos y si se puede cancelar. */
    public function manage(string $token)
    {
        $appointment = Appointment::with(['service', 'barber'])->where('manage_token', $token)->firstOrFail();

        // Si volvió del pago antes que el webhook, se confirma consultando a Recurrente.
        if ($appointment->deposit_status === 'pending') {
            app(\App\Services\DepositService::class)->refresh($appointment);
            $appointment->refresh()->load(['service', 'barber']);
        }

        $canCancel = true;
        try {
            $appointment->assertModifiable();
        } catch (ValidationException) {
            $canCancel = false;
        }

        return response()->json([
            'appointment' => $appointment->toPublicArray(),
            'can_cancel' => $canCancel,
            'cancel_hours' => (int) config('booking.cancel_hours_before', 2),
            'deposit_checkout_url' => $appointment->deposit_status === 'pending' ? $appointment->deposit_checkout_url : null,
        ]);
    }

    public function cancelByToken(string $token)
    {
        $appointment = DB::transaction(function () use ($token) {
            $appointment = Appointment::where('manage_token', $token)->lockForUpdate()->firstOrFail();
            $appointment->assertModifiable();
            $appointment->update(['status' => Appointment::STATUS_CANCELLED]);

            return $appointment;
        });

        app(NotificationLogService::class)->log([
            'user_id' => $appointment->user_id,
            'type' => 'appointment.cancelled',
            ...NotificationLogService::customerTarget($appointment->customer_email, $appointment->customer_phone),
            'subject' => 'Cita cancelada '.$appointment->code,
            'body' => "La cita {$appointment->code} fue cancelada desde el enlace del turno.",
            'related_type' => 'appointment',
            'related_id' => $appointment->id,
            'meta' => ['code' => $appointment->code, 'via' => 'manage_link'],
        ]);

        return response()->json([
            'message' => 'Turno cancelado. ¡Te esperamos otro día!',
            'appointment' => $appointment->load(['service', 'barber'])->toPublicArray(),
        ]);
    }

    /** Archivo .ics para agregar el turno al calendario (iPhone, Outlook, Google). */
    public function ics(string $token)
    {
        $appointment = Appointment::with(['service', 'barber'])->where('manage_token', $token)->firstOrFail();
        $site = \App\Models\Setting::site();
        $name = (string) ($site['name'] ?? config('app.name'));
        $location = trim(implode(', ', array_filter([(string) ($site['address'] ?? ''), (string) ($site['city'] ?? '')])));

        $tz = (string) config('app.timezone');
        $start = Carbon::parse($appointment->date->toDateString().' '.$appointment->start_time, $tz);
        $end = Carbon::parse($appointment->date->toDateString().' '.$appointment->end_time, $tz);
        $escape = fn (string $v) => str_replace(["\\", ';', ',', "\n"], ['\\\\', '\\;', '\\,', '\\n'], $v);

        $summary = trim(($appointment->service?->name ?? 'Turno').' · '.$name);
        $description = "Código {$appointment->code}".($appointment->barber ? " · con {$appointment->barber->name}" : '')
            ."\nVer o cancelar: {$appointment->manageUrl()}";

        $lines = [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'PRODID:-//'.$escape($name).'//Reservas//ES',
            'CALSCALE:GREGORIAN',
            'METHOD:PUBLISH',
            'BEGIN:VEVENT',
            'UID:'.$appointment->code.'@'.(parse_url((string) config('app.frontend_url'), PHP_URL_HOST) ?: 'barberia'),
            'DTSTAMP:'.now()->utc()->format('Ymd\THis\Z'),
            'DTSTART:'.$start->copy()->utc()->format('Ymd\THis\Z'),
            'DTEND:'.$end->copy()->utc()->format('Ymd\THis\Z'),
            'SUMMARY:'.$escape($summary),
            'DESCRIPTION:'.$escape($description),
            'LOCATION:'.$escape($location),
            'URL:'.$appointment->manageUrl(),
            'STATUS:'.($appointment->status === Appointment::STATUS_CANCELLED ? 'CANCELLED' : 'CONFIRMED'),
            'BEGIN:VALARM',
            'TRIGGER:-PT1H',
            'ACTION:DISPLAY',
            'DESCRIPTION:'.$escape($summary),
            'END:VALARM',
            'END:VEVENT',
            'END:VCALENDAR',
        ];

        return response(implode("\r\n", $lines)."\r\n", 200, [
            'Content-Type' => 'text/calendar; charset=utf-8',
            'Content-Disposition' => 'attachment; filename="turno-'.$appointment->code.'.ics"',
        ]);
    }

    public function show(string $code)
    {
        $appointment = Appointment::with(['service', 'barber'])
            ->where('code', strtoupper(trim($code)))
            ->firstOrFail();

        // Consulta pública por código: no exponer datos personales del cliente.
        $payload = $appointment->toPublicArray();
        unset($payload['customer_name'], $payload['customer_phone'], $payload['notes'], $payload['payment_method'], $payload['paid_cents'], $payload['tip_cents'], $payload['paid_at']);

        return response()->json(['appointment' => $payload]);
    }
}
