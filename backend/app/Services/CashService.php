<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\CashClosing;
use App\Models\CustomerPackage;
use App\Models\GiftCard;
use App\Models\Order;
use App\Models\Redemption;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Cobros de turnos, caja del día y comisiones de barberos.
 *
 * - El cobro se registra al validar el turno (panel) o después desde Admin > Citas.
 * - La comisión es un % del monto cobrado por el servicio (sin la propina) y se
 *   congela en el turno al cobrarlo. La propina va completa al barbero.
 */
class CashService
{
    public const METHOD_LABELS = ['cash' => 'Efectivo', 'card' => 'Tarjeta', 'transfer' => 'Transferencia'];
    public const PREPAID_LABELS = ['package' => 'Paquete', 'gift_card' => 'Tarjeta de regalo'];

    public function recordPayment(Appointment $appointment, string $method, ?int $paidCents, int $tipCents, ?User $by, ?string $giftCode = null, ?string $reference = null): Appointment
    {
        $reference = trim((string) $reference);
        if (in_array($method, Appointment::REFERENCE_METHODS, true) && $reference === '') {
            throw ValidationException::withMessages([
                'payment_reference' => $method === 'card'
                    ? 'Escribí el número de autorización de la tarjeta.'
                    : 'Escribí el número de la transferencia.',
            ]);
        }

        if ($appointment->status !== Appointment::STATUS_COMPLETED) {
            throw ValidationException::withMessages(['payment' => 'Solo se cobran turnos completados.']);
        }
        if (! in_array($method, [...Appointment::PAYMENT_METHODS, ...Appointment::PREPAID_METHODS], true)) {
            throw ValidationException::withMessages(['payment_method' => 'Medio de pago inválido.']);
        }
        if ($appointment->customer_package_id || $appointment->gift_card_id) {
            throw ValidationException::withMessages(['payment' => 'Ese turno ya se cobró con un paquete o tarjeta de regalo.']);
        }

        return DB::transaction(function () use ($appointment, $method, $paidCents, $tipCents, $by, $giftCode, $reference) {
            $commission = $appointment->commission_percent
                ?? (int) (Barber::whereKey($appointment->barber_id)->value('commission_percent') ?? 0);
            $deposit = $appointment->deposit_status === 'paid' ? (int) $appointment->deposit_cents : 0;
            $amount = max(0, $paidCents ?? ((int) $appointment->price_cents - $deposit));
            $extra = [];

            if ($method === 'package') {
                if (! $appointment->user_id) {
                    throw ValidationException::withMessages(['payment_method' => 'Para usar un paquete el turno tiene que ser de un cliente con cuenta.']);
                }
                $package = CustomerPackage::where('user_id', $appointment->user_id)
                    ->lockForUpdate()
                    ->orderByRaw('expires_at IS NULL, expires_at')
                    ->get()
                    ->first(fn (CustomerPackage $p) => $p->isUsable((int) $appointment->service_id));
                if (! $package) {
                    throw ValidationException::withMessages(['payment_method' => 'El cliente no tiene un paquete vigente para este servicio.']);
                }
                $package->increment('sessions_used');
                $amount = $package->sessionValueCents(); // valor de la sesión: base de la comisión
                $extra['customer_package_id'] = $package->id;
            }

            if ($method === 'gift_card') {
                $card = GiftCard::where('code', strtoupper(trim((string) $giftCode)))->lockForUpdate()->first();
                if (! $card || ! $card->isUsable()) {
                    throw ValidationException::withMessages(['gift_code' => 'La tarjeta de regalo no existe, venció o no tiene saldo.']);
                }
                if ($card->balance_cents < $amount) {
                    throw ValidationException::withMessages([
                        'gift_code' => 'A la tarjeta le quedan Q'.number_format($card->balance_cents / 100, 2).': no alcanza para este cobro.',
                    ]);
                }
                $card->decrement('balance_cents', $amount);
                $extra['gift_card_id'] = $card->id;
            }

            $appointment->forceFill([
                'payment_method' => $method,
                // Solo tarjeta y transferencia llevan comprobante.
                'payment_reference' => in_array($method, Appointment::REFERENCE_METHODS, true) ? mb_substr($reference, 0, 60) : null,
                'paid_cents' => $amount,
                'tip_cents' => max(0, $tipCents),
                'commission_percent' => $commission,
                'paid_at' => $appointment->paid_at ?? now(),
                'paid_by' => $by?->id,
            ] + $extra)->save();

            return $appointment;
        });
    }

    public function sellPackage(User $client, \App\Models\Package $package, string $method, User $by): CustomerPackage
    {
        return CustomerPackage::create([
            'user_id' => $client->id,
            'package_id' => $package->id,
            'name' => $package->name,
            'service_id' => $package->service_id,
            'sessions_total' => $package->sessions,
            'price_paid_cents' => $package->price_cents,
            'payment_method' => $method,
            'expires_at' => $package->validity_days > 0 ? now()->addDays($package->validity_days)->endOfDay() : null,
            'sold_by' => $by->id,
        ]);
    }

    /** Total del servicio: lo cobrado en el local más la seña pagada en línea. */
    public static function serviceTotal(Appointment $appointment): int
    {
        return (int) $appointment->paid_cents + ($appointment->deposit_status === 'paid' ? (int) $appointment->deposit_cents : 0);
    }

    public static function commissionCents(int $paidCents, int $percent): int
    {
        return intdiv($paidCents * max(0, min(100, $percent)), 100);
    }

    /**
     * Resumen de caja de un día. Con $barberId, solo lo de ese barbero (sin tienda).
     */
    public function daySummary(string $date, ?int $barberId = null): array
    {
        $day = Carbon::parse($date)->toDateString();

        $completed = Appointment::with(['barber:id,name', 'service:id,name', 'extras:id,appointment_id,name'])
            ->where('status', Appointment::STATUS_COMPLETED)
            ->whereDate('date', $day)
            ->when($barberId, fn ($q) => $q->where('barber_id', $barberId))
            ->orderBy('start_time')
            ->get();

        $paid = $completed->whereNotNull('paid_at');
        $unpaid = $completed->whereNull('paid_at');

        $orders = $barberId ? collect() : Order::where('status', Order::STATUS_DELIVERED)
            ->whereDate('paid_at', $day)
            ->get(['id', 'code', 'customer_name', 'total_cents', 'payment_method', 'payment_reference', 'paid_at']);

        // Ventas de paquetes y tarjetas de regalo de ese día (el dinero entra ahora;
        // cuando después se usan, el turno ya no suma a la caja).
        $packageSales = $barberId ? collect() : CustomerPackage::whereDate('created_at', $day)->get(['price_paid_cents', 'payment_method']);
        $giftSales = $barberId ? collect() : GiftCard::whereDate('created_at', $day)->get(['initial_cents', 'payment_method']);

        $methods = [];
        foreach (array_keys(self::METHOD_LABELS) as $method) {
            $services = (int) $paid->where('payment_method', $method)->sum('paid_cents');
            // Las propinas siempre entran a la caja con el medio con que se pagó el turno;
            // si fue con prepago, se asume efectivo.
            $tips = (int) $paid->where('payment_method', $method)->sum('tip_cents')
                + ($method === 'cash' ? (int) $paid->whereIn('payment_method', Appointment::PREPAID_METHODS)->sum('tip_cents') : 0);
            $shop = (int) $orders->where('payment_method', $method)->sum('total_cents');
            $prepaid = (int) $packageSales->where('payment_method', $method)->sum('price_paid_cents')
                + (int) $giftSales->where('payment_method', $method)->sum('initial_cents');
            $methods[$method] = [
                'label' => self::METHOD_LABELS[$method],
                'services_cents' => $services,
                'tips_cents' => $tips,
                'shop_cents' => $shop,
                'prepaid_sales_cents' => $prepaid,
                'total_cents' => $services + $tips + $shop + $prepaid,
            ];
        }

        $barbers = $paid->groupBy('barber_id')->map(function ($rows, $id) {
            $services = (int) $rows->sum(fn ($a) => self::serviceTotal($a));
            $commission = (int) $rows->sum(fn ($a) => self::commissionCents(self::serviceTotal($a), (int) $a->commission_percent));
            $tips = (int) $rows->sum('tip_cents');

            return [
                'barber_id' => (int) $id,
                'barber_name' => $rows->first()->barber?->name ?? '—',
                'appointments' => $rows->count(),
                'services_cents' => $services,
                'tips_cents' => $tips,
                'commission_cents' => $commission,
                'to_pay_cents' => $commission + $tips,
            ];
        })->sortByDesc('services_cents')->values();

        $expectedCash = $methods['cash']['total_cents'];

        return [
            'date' => $day,
            'barber_id' => $barberId,
            'methods' => $methods,
            'totals' => [
                'services_cents' => (int) $paid->whereIn('payment_method', Appointment::PAYMENT_METHODS)->sum('paid_cents'),
                'tips_cents' => (int) $paid->sum('tip_cents'),
                'shop_cents' => (int) $orders->sum('total_cents'),
                'total_cents' => array_sum(array_column($methods, 'total_cents')),
                'expected_cash_cents' => $expectedCash,
                'prepaid_used_cents' => (int) $paid->whereIn('payment_method', Appointment::PREPAID_METHODS)->sum('paid_cents'),
                // Señas pagadas en línea de los turnos del día (no entran al efectivo de la caja).
                'online_deposits_cents' => (int) $completed->where('deposit_status', 'paid')->sum('deposit_cents'),
                'paid_appointments' => $paid->count(),
                'unpaid_appointments' => $unpaid->count(),
            ],
            'barbers' => $barbers,
            'unpaid' => $unpaid->map(fn (Appointment $a) => [
                'id' => $a->id,
                'code' => $a->code,
                'start_time' => substr((string) $a->start_time, 0, 5),
                'customer_name' => $a->customer_name,
                'barber_name' => $a->barber?->name,
                'service_name' => collect([$a->service?->name])->merge($a->extras->pluck('name'))->filter()->implode(' + '),
                'price_cents' => (int) $a->price_cents,
            ])->values(),
            'orders' => $orders->map(fn (Order $o) => [
                'code' => $o->code,
                'customer_name' => $o->customer_name,
                'total_cents' => (int) $o->total_cents,
                'payment_method' => $o->payment_method,
                'payment_reference' => $o->payment_reference,
            ])->values(),
            // Premios entregados ese día con puntos (servicio o producto sin cobro).
            'redemptions' => Redemption::with(['reward', 'user', 'barber', 'usedBy'])
                ->where('status', 'used')
                ->whereDate('used_at', $day)
                ->when($barberId, fn ($q) => $q->where('barber_id', $barberId))
                ->orderBy('used_at')
                ->get()
                ->map(fn (Redemption $r) => $r->toStaffArray())
                ->values(),
            'closings' => CashClosing::with(['barber:id,name', 'user:id,name'])
                ->whereDate('date', $day)
                ->when($barberId, fn ($q) => $q->where('barber_id', $barberId))
                ->latest()
                ->get()
                ->map->toAdminArray()
                ->values(),
        ];
    }

    /**
     * Cierra la caja de un día (de todo el studio o de un barbero). Se cierra una sola vez:
     * un segundo cierre del mismo día duplicaría los números de los reportes.
     */
    public function close(string $date, int $countedCashCents, ?int $barberId, ?string $notes, User $by): CashClosing
    {
        // El lock evita que dos personas cierren a la vez el mismo día.
        return Cache::lock("cash-close:{$date}:".($barberId ?? 'studio'), 10)->block(5, function () use ($date, $countedCashCents, $barberId, $notes, $by) {
            if ($this->closingFor($date, $barberId)) {
                throw ValidationException::withMessages([
                    'counted_cash_cents' => 'La caja de ese día ya está cerrada.',
                ]);
            }

            return $this->createClosing($date, $countedCashCents, $barberId, $notes, $by);
        });
    }

    /** Cierre ya hecho de ese día y alcance (todo el studio = sin barbero). */
    public function closingFor(string $date, ?int $barberId): ?CashClosing
    {
        return CashClosing::whereDate('date', $date)
            ->when($barberId, fn ($q) => $q->where('barber_id', $barberId), fn ($q) => $q->whereNull('barber_id'))
            ->first();
    }

    private function createClosing(string $date, int $countedCashCents, ?int $barberId, ?string $notes, User $by): CashClosing
    {
        $summary = $this->daySummary($date, $barberId);
        $expected = (int) $summary['totals']['expected_cash_cents'];

        return CashClosing::create([
            'date' => $summary['date'],
            'barber_id' => $barberId,
            'expected_cash_cents' => $expected,
            'counted_cash_cents' => $countedCashCents,
            'difference_cents' => $countedCashCents - $expected,
            'totals' => $summary['totals'] + ['methods' => $summary['methods']],
            'notes' => $notes,
            'user_id' => $by->id,
        ])->load(['barber:id,name', 'user:id,name']);
    }

    /** Comisiones y propinas por barbero en un período (turnos cobrados). */
    public function commissions(string $from, string $to): array
    {
        $rows = Appointment::with('barber:id,name,commission_percent')
            ->where('status', Appointment::STATUS_COMPLETED)
            ->whereNotNull('paid_at')
            ->whereDate('date', '>=', $from)
            ->whereDate('date', '<=', $to)
            ->get(['id', 'barber_id', 'paid_cents', 'tip_cents', 'commission_percent', 'deposit_cents', 'deposit_status']);

        $barbers = $rows->groupBy('barber_id')->map(function ($items, $id) {
            $services = (int) $items->sum(fn ($a) => self::serviceTotal($a));
            $commission = (int) $items->sum(fn ($a) => self::commissionCents(self::serviceTotal($a), (int) $a->commission_percent));
            $tips = (int) $items->sum('tip_cents');

            return [
                'barber_id' => (int) $id,
                'barber_name' => $items->first()->barber?->name ?? '—',
                'current_percent' => (int) ($items->first()->barber?->commission_percent ?? 0),
                'appointments' => $items->count(),
                'services_cents' => $services,
                'commission_cents' => $commission,
                'tips_cents' => $tips,
                'to_pay_cents' => $commission + $tips,
                'shop_share_cents' => $services - $commission,
            ];
        })->sortByDesc('services_cents')->values();

        return [
            'from' => $from,
            'to' => $to,
            'barbers' => $barbers,
            'totals' => [
                'services_cents' => (int) $barbers->sum('services_cents'),
                'commission_cents' => (int) $barbers->sum('commission_cents'),
                'tips_cents' => (int) $barbers->sum('tips_cents'),
                'to_pay_cents' => (int) $barbers->sum('to_pay_cents'),
                'shop_share_cents' => (int) $barbers->sum('shop_share_cents'),
            ],
        ];
    }
}
