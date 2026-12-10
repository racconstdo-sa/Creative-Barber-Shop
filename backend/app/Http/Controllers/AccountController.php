<?php

namespace App\Http\Controllers;

use App\Services\MessageTemplates;
use App\Models\Appointment;
use App\Models\Barber;
use App\Models\Coupon;
use App\Models\InventoryMovement;
use App\Models\Order;
use App\Models\Product;
use App\Models\Reward;
use App\Models\Service;
use App\Services\LoyaltyService;
use App\Services\NotificationLogService;
use App\Services\SlotService;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class AccountController extends Controller
{
    public function show(Request $request)
    {
        $user = $request->user();

        $appointments = $user->appointments()
            ->with(['service', 'barber'])
            ->orderByDesc('date')
            ->orderByDesc('start_time')
            ->get();

        $upcoming = $appointments->filter(fn (Appointment $appointment) => $appointment->isUpcoming()
            && in_array($appointment->status, [Appointment::STATUS_PENDING, Appointment::STATUS_CONFIRMED], true))
            ->sortBy(fn (Appointment $appointment) => $appointment->date->toDateString().' '.$appointment->start_time)
            ->values();

        $history = $appointments->reject(fn (Appointment $appointment) => $upcoming->contains('id', $appointment->id))
            ->values();

        $redemptions = $user->redemptions()
            ->with('reward')
            ->orderByDesc('id')
            ->get();

        return response()->json([
            'user' => $user->toPublicArray(),
            'balance' => $user->pointsBalance(),
            // QR fijo del cliente: lo escanea el barbero si llega sin cita.
            'member_code' => $user->ensureMemberCode(),
            // El dueño de la cuenta recibe el enlace privado (calendario, cancelar sin sesión).
            'upcoming' => $upcoming->map(fn (Appointment $a) => $a->toPublicArray() + ['manage_token' => $a->manage_token])->values(),
            'history' => $history->take(12)->map->toPublicArray()->values(),
            'transactions' => $user->loyaltyTransactions()->latest()->take(30)->get()->map->toPublicArray()->values(),
            'redemptions' => $redemptions->map->toPublicArray()->values(),
            'rewards' => Reward::where('is_active', true)->orderBy('sort')->get()->map->toPublicArray()->values(),
            'orders' => $user->orders()->with('items')->latest()->get()->map->toPublicArray()->values(),
            'packages' => \App\Models\CustomerPackage::with('service:id,name')->where('user_id', $user->id)->latest()->get()->map->toPublicArray()->values(),
        ]);
    }

    public function cancel(Request $request, string $code)
    {
        $appointment = DB::transaction(function () use ($request, $code) {
            $appointment = $request->user()->appointments()
                ->where('code', strtoupper(trim($code)))
                ->lockForUpdate()
                ->firstOrFail();

            $appointment->assertModifiable();
            $appointment->update(['status' => Appointment::STATUS_CANCELLED]);

            return $appointment;
        });

        app(NotificationLogService::class)->log([
            'user_id' => $request->user()->id,
            'type' => 'appointment.cancelled',
            ...NotificationLogService::customerTarget($appointment->customer_email, $appointment->customer_phone),
            'subject' => 'Cita cancelada ' . $appointment->code,
            'template' => ['appointment.cancelled', MessageTemplates::appointmentVars($appointment)],
            'related_type' => 'appointment',
            'related_id' => $appointment->id,
            'meta' => ['code' => $appointment->code],
        ]);

        return response()->json(['message' => 'Turno cancelado.', 'appointment' => $appointment->toPublicArray()]);
    }

    public function reschedule(Request $request, string $code, SlotService $slots, LoyaltyService $loyalty)
    {
        $data = $request->validate([
            'service_id' => ['required', 'integer', 'exists:services,id'],
            'barber_id' => ['required', 'integer', 'exists:barbers,id'],
            'date' => ['required', 'date_format:Y-m-d', 'after_or_equal:today', 'before_or_equal:+1 year'],
            'start_time' => ['required', 'date_format:H:i'],
        ]);

        $service = Service::where('is_active', true)->findOrFail($data['service_id']);
        $barber = Barber::where('is_active', true)->findOrFail($data['barber_id']);
        $start = Carbon::createFromFormat('Y-m-d H:i', $data['date'].' '.$data['start_time']);
        $end = $start->copy()->addMinutes($service->duration_min);
        $pointsExpected = $loyalty->pointsFor((int) $service->price_cents);

        $appointment = DB::transaction(function () use ($request, $code, $slots, $service, $barber, $data, $start, $end, $pointsExpected) {
            $appointment = $request->user()->appointments()
                ->where('code', strtoupper(trim($code)))
                ->lockForUpdate()
                ->firstOrFail();

            $appointment->assertModifiable();

            // Serializa los cambios de la agenda del barbero (ver AppointmentController::store).
            Barber::whereKey($barber->id)->lockForUpdate()->first();

            if (! $slots->isAvailable($barber, $service, $data['date'], $data['start_time'], $appointment->id)) {
                throw ValidationException::withMessages([
                    'start_time' => 'Ese horario ya no está disponible. Elegí otro, porfa.',
                ]);
            }

            $taken = Appointment::where('barber_id', $barber->id)
                ->whereDate('date', $data['date'])
                ->where('id', '!=', $appointment->id)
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

            $appointment->update([
                'service_id' => $service->id,
                'barber_id' => $barber->id,
                'date' => $data['date'],
                'start_time' => $start->format('H:i:s'),
                'end_time' => $end->format('H:i:s'),
                'price_cents' => $service->price_cents,
                'points_expected' => $pointsExpected,
            ]);

            return $appointment;
        });

        $appointment->load(['service', 'barber']);

        app(NotificationLogService::class)->log([
            'user_id' => $request->user()->id,
            'type' => 'appointment.rescheduled',
            ...NotificationLogService::customerTarget($appointment->customer_email, $appointment->customer_phone),
            'subject' => 'Cita reprogramada ' . $appointment->code,
            'template' => ['appointment.rescheduled', MessageTemplates::appointmentVars($appointment)],
            'related_type' => 'appointment',
            'related_id' => $appointment->id,
            'meta' => ['code' => $appointment->code, 'date' => $appointment->date->toDateString(), 'start_time' => substr((string)$appointment->start_time,0,5)],
        ]);

        return response()->json([
            'message' => 'Listo, tu turno se movió al nuevo horario.',
            'appointment' => $appointment->toPublicArray(),
            'points_to_earn' => $pointsExpected,
        ]);
    }

    public function redeem(Request $request, LoyaltyService $loyalty)
    {
        $data = $request->validate([
            'reward_id' => ['required', 'integer', 'exists:rewards,id'],
        ]);

        if (! $request->user()->hasVerifiedEmail()) {
            return response()->json([
                'message' => 'Confirmá tu correo para canjear puntos. Te podemos reenviar el enlace desde Mi cuenta.',
                'code' => 'email_unverified',
            ], 403);
        }

        $reward = Reward::findOrFail($data['reward_id']);
        $redemption = $loyalty->redeem($request->user(), $reward);

        return response()->json([
            'message' => '¡Canjeado! Mostralo en el studio.',
            'redemption' => $redemption->toPublicArray(),
            'balance' => $request->user()->pointsBalance(),
        ], 201);
    }

    public function updatePreferences(Request $request)
    {
        $data = $request->validate([
            'comeback_reminders' => ['sometimes', 'boolean'],
            'barber_alerts' => ['sometimes', 'boolean'],
            'marketing_opt_out' => ['sometimes', 'boolean'],
            'birthday' => ['sometimes', 'nullable', 'date_format:Y-m-d', 'before:today', 'after:1900-01-01'],
        ]);

        $request->user()->update($data);

        $message = match (true) {
            array_key_exists('comeback_reminders', $data) => $data['comeback_reminders']
                ? 'Listo, te avisamos cuando te toque el próximo corte.'
                : 'Listo, ya no te mandamos el aviso de "ya te toca".',
            array_key_exists('barber_alerts', $data) => $data['barber_alerts']
                ? 'Listo, te avisamos de turnos nuevos, cancelados o movidos.'
                : 'Listo, ya no te avisamos de cambios en tu agenda.',
            array_key_exists('marketing_opt_out', $data) => $data['marketing_opt_out']
                ? 'Listo, no te mandamos más promociones.'
                : 'Listo, te avisamos de promociones y novedades.',
            array_key_exists('birthday', $data) => $data['birthday'] ? '¡Anotado! Te vamos a saludar ese día.' : 'Quitamos tu cumpleaños.',
            default => 'Preferencias guardadas.',
        };

        return response()->json([
            'message' => $message,
            'user' => $request->user()->fresh()->toPublicArray(),
        ]);
    }

    public function cancelOrder(Request $request, string $code)
    {
        $order = DB::transaction(function () use ($request, $code) {
            $order = $request->user()->orders()
                ->with('items')
                ->where('code', strtoupper(trim($code)))
                ->lockForUpdate()
                ->firstOrFail();

            if ($order->status !== Order::STATUS_PENDING) {
                throw ValidationException::withMessages([
                    'order' => 'Ese pedido ya no se puede cancelar.',
                ]);
            }

            $order->update(['status' => Order::STATUS_CANCELLED]);
            if ($order->coupon_id) {
                Coupon::where('id', $order->coupon_id)->where('used_count', '>', 0)->decrement('used_count');
            }

            foreach ($order->items as $item) {
                if ($item->product_id) {
                    $product = Product::where('id', $item->product_id)->lockForUpdate()->first();
                    if ($product) {
                        $before = (int) $product->stock;
                        $product->increment('stock', $item->quantity);
                        InventoryMovement::create([
                            'product_id' => $product->id,
                            'user_id' => $request->user()->id,
                            'quantity' => (int) $item->quantity,
                            'unit_cost_cents' => $product->cost_cents,
                            'stock_before' => $before,
                            'stock_after' => $before + (int) $item->quantity,
                            'type' => 'order.cancelled',
                            'reason' => 'return',
                            'reference_type' => 'order',
                            'reference_id' => $order->id,
                            'note' => 'Devolución por cancelación de pedido ' . $order->code,
                        ]);
                    }
                }
            }

            return $order;
        });

        $order->load('items');
        app(NotificationLogService::class)->log([
            'user_id' => $request->user()->id,
            'type' => 'order.cancelled',
            ...NotificationLogService::customerTarget($order->customer_email, $order->customer_phone),
            'subject' => 'Pedido cancelado ' . $order->code,
            'template' => ['order.cancelled', MessageTemplates::orderVars($order)],
            'related_type' => 'order',
            'related_id' => $order->id,
            'meta' => ['code' => $order->code],
        ]);
        try {
            app(\App\Services\StaffAlertService::class)->orderCancelled($order);
        } catch (\Throwable $e) {
            report($e);
        }

        return response()->json([
            'message' => 'Pedido cancelado. El stock volvió a la tienda.',
            'order' => $order->toPublicArray(),
        ]);
    }
}
