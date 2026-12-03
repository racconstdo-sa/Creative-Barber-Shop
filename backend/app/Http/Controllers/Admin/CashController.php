<?php

namespace App\Http\Controllers\Admin;

use App\Models\Appointment;
use App\Services\CashService;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

class CashController extends AdminController
{
    public function __construct(private readonly CashService $cash) {}

    /** Caja del día: totales por medio de pago, por barbero, turnos sin cobrar y cierres. */
    public function show(Request $request)
    {
        $data = $request->validate([
            'date' => ['nullable', 'date_format:Y-m-d'],
            'barber_id' => ['nullable', 'integer', 'exists:barbers,id'],
        ]);

        return response()->json($this->cash->daySummary(
            $data['date'] ?? Carbon::today()->toDateString(),
            isset($data['barber_id']) ? (int) $data['barber_id'] : null,
        ));
    }

    public function close(Request $request)
    {
        $data = $request->validate([
            'date' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
            'barber_id' => ['nullable', 'integer', 'exists:barbers,id'],
            'counted_cash_cents' => ['required', 'integer', 'min:0', 'max:100000000'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $closing = $this->cash->close(
            $data['date'],
            (int) $data['counted_cash_cents'],
            isset($data['barber_id']) ? (int) $data['barber_id'] : null,
            $data['notes'] ?? null,
            $request->user(),
        );
        $this->audit($request, 'cash.closed', 'cash_closing', $closing->id, $closing->date?->toDateString(), null, $closing->toAdminArray());

        $diff = $closing->difference_cents;

        return response()->json([
            'message' => $diff === 0
                ? 'Caja cerrada: cuadra exacto.'
                : 'Caja cerrada con una diferencia de Q'.number_format(abs($diff) / 100, 2).($diff > 0 ? ' de más.' : ' de menos.'),
            'closing' => $closing->toAdminArray(),
        ], 201);
    }

    /** Registrar o corregir el cobro de un turno completado. */
    public function pay(Request $request, Appointment $appointment)
    {
        $data = $request->validate([
            'payment_method' => ['required', 'string', 'in:'.implode(',', [...Appointment::PAYMENT_METHODS, ...Appointment::PREPAID_METHODS])],
            'gift_code' => ['nullable', 'string', 'max:20'],
            'payment_reference' => ['nullable', 'string', 'max:60'],
            'paid_cents' => ['nullable', 'integer', 'min:0', 'max:10000000'],
            'tip_cents' => ['nullable', 'integer', 'min:0', 'max:10000000'],
        ]);

        $before = $appointment->only(['payment_method', 'payment_reference', 'paid_cents', 'tip_cents', 'paid_at']);
        $this->cash->recordPayment(
            $appointment,
            $data['payment_method'],
            isset($data['paid_cents']) ? (int) $data['paid_cents'] : null,
            (int) ($data['tip_cents'] ?? 0),
            $request->user(),
            $data['gift_code'] ?? null,
            $data['payment_reference'] ?? null,
        );
        $this->audit($request, 'appointment.paid', 'appointment', $appointment->id, $appointment->code, $before, $appointment->only(['payment_method', 'payment_reference', 'paid_cents', 'tip_cents', 'paid_at']));

        return response()->json([
            'message' => 'Cobro registrado.',
            'appointment' => [
                'id' => $appointment->id,
                'payment_method' => $appointment->payment_method,
                'payment_reference' => $appointment->payment_reference,
                'paid_cents' => $appointment->paid_cents,
                'tip_cents' => $appointment->tip_cents,
                'paid_at' => $appointment->paid_at?->toIso8601String(),
            ],
        ]);
    }

    public function commissions(Request $request)
    {
        $data = $request->validate([
            'from' => ['required', 'date_format:Y-m-d'],
            'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
        ]);

        return response()->json($this->cash->commissions($data['from'], $data['to']));
    }
}
