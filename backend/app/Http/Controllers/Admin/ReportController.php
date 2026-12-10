<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\Order;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ReportController extends Controller
{
    public function appointments(Request $request): StreamedResponse
    {
        $validated = $request->validate([
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d'],
            'status' => ['nullable', 'in:pending,confirmed,completed,cancelled,no_show'],
            'barber_id' => ['nullable', 'integer', 'exists:barbers,id'],
        ]);

        $query = Appointment::with(['service', 'barber', 'user', 'extras'])
            ->orderBy('date')
            ->orderBy('start_time');

        if (!empty($validated['date_from'])) $query->whereDate('date', '>=', $validated['date_from']);
        if (!empty($validated['date_to'])) $query->whereDate('date', '<=', $validated['date_to']);
        if (!empty($validated['status'])) $query->where('status', $validated['status']);
        if (!empty($validated['barber_id'])) $query->where('barber_id', $validated['barber_id']);

        $filename = 'citas-' . now()->format('Ymd-His') . '.csv';

        return response()->streamDownload(function () use ($query) {
            $out = fopen('php://output', 'w');
            fputcsv($out, ['codigo', 'fecha', 'inicio', 'fin', 'estado', 'cliente', 'telefono', 'email', 'servicio', 'extras', 'barbero', 'precio_q', 'medio_pago', 'comprobante', 'puntos_esperados', 'puntos_acreditados', 'checkin', 'notas', 'usuario_id']);
            $query->chunk(200, function ($rows) use ($out) {
                foreach ($rows as $a) {
                    fputcsv($out, [
                        $a->code,
                        $a->date?->format('d/m/Y'),
                        substr((string) $a->start_time, 0, 5),
                        substr((string) $a->end_time, 0, 5),
                        $a->status,
                        $a->customer_name,
                        $a->customer_phone,
                        $a->customer_email,
                        $a->service?->name,
                        $a->extras->pluck('name')->implode(' + '),
                        $a->barber?->name,
                        number_format($a->price_cents / 100, 2, '.', ''),
                        $a->payment_method,
                        $a->payment_reference,
                        $a->points_expected,
                        $a->points_awarded,
                        $a->checked_in_at?->format('d/m/Y H:i'),
                        $a->notes,
                        $a->user_id,
                    ]);
                }
            });
            fclose($out);
        }, $filename, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    public function orders(Request $request): StreamedResponse
    {
        $validated = $request->validate([
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d'],
            'status' => ['nullable', 'in:pending,ready,delivered,cancelled'],
        ]);

        $query = Order::with('items')->orderByDesc('created_at');
        if (!empty($validated['date_from'])) $query->whereDate('created_at', '>=', $validated['date_from']);
        if (!empty($validated['date_to'])) $query->whereDate('created_at', '<=', $validated['date_to']);
        if (!empty($validated['status'])) $query->where('status', $validated['status']);

        $filename = 'pedidos-' . now()->format('Ymd-His') . '.csv';

        return response()->streamDownload(function () use ($query) {
            $out = fopen('php://output', 'w');
            fputcsv($out, ['codigo', 'fecha', 'estado', 'cliente', 'telefono', 'email', 'subtotal_q', 'descuento_q', 'cupon', 'total_q', 'items', 'notas', 'medio_pago', 'comprobante']);
            $query->chunk(200, function ($rows) use ($out) {
                foreach ($rows as $o) {
                    $items = $o->items->map(fn ($i) => "{$i->quantity}x {$i->name}")->implode(' | ');
                    fputcsv($out, [
                        $o->code,
                        $o->created_at?->toDateTimeString(),
                        $o->status,
                        $o->customer_name,
                        $o->customer_phone,
                        $o->customer_email,
                        number_format(($o->subtotal_cents ?: $o->total_cents) / 100, 2, '.', ''),
                        number_format(($o->discount_cents ?? 0) / 100, 2, '.', ''),
                        $o->coupon_code,
                        number_format($o->total_cents / 100, 2, '.', ''),
                        $items,
                        $o->notes,
                        $o->payment_method,
                        $o->payment_reference,
                    ]);
                }
            });
            fclose($out);
        }, $filename, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    public function summary(Request $request)
    {
        $validated = $request->validate([
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d'],
        ]);

        $tz = config('app.timezone');
        $from = $validated['date_from'] ?? now($tz)->startOfMonth()->toDateString();
        $to = $validated['date_to'] ?? now($tz)->toDateString();

        $apptBase = Appointment::query()->whereDate('date', '>=', $from)->whereDate('date', '<=', $to);
        $completedAppts = (clone $apptBase)->where('status', Appointment::STATUS_COMPLETED);

        $appointments = [
            'total' => (clone $apptBase)->count(),
            'pending' => (clone $apptBase)->where('status', Appointment::STATUS_PENDING)->count(),
            'confirmed' => (clone $apptBase)->where('status', Appointment::STATUS_CONFIRMED)->count(),
            'completed' => (clone $apptBase)->where('status', Appointment::STATUS_COMPLETED)->count(),
            'cancelled' => (clone $apptBase)->where('status', Appointment::STATUS_CANCELLED)->count(),
            'no_show' => (clone $apptBase)->where('status', Appointment::STATUS_NO_SHOW)->count(),
            'revenue_cents' => (int) (clone $completedAppts)->sum('price_cents'),
            'points_awarded' => (int) (clone $completedAppts)->sum('points_awarded'),
        ];

        $byBarber = Appointment::query()
            ->selectRaw('barber_id, COUNT(*) as total, SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as completed, SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as no_show, SUM(CASE WHEN status = ? THEN price_cents ELSE 0 END) as revenue_cents', [Appointment::STATUS_COMPLETED, Appointment::STATUS_NO_SHOW, Appointment::STATUS_COMPLETED])
            ->whereDate('date', '>=', $from)
            ->whereDate('date', '<=', $to)
            ->groupBy('barber_id')
            ->with('barber:id,name')
            ->orderByDesc('revenue_cents')
            ->get()
            ->map(fn ($row) => [
                'barber_id' => $row->barber_id,
                'barber_name' => $row->barber?->name ?? 'Sin barbero',
                'total' => (int) $row->total,
                'completed' => (int) $row->completed,
                'no_show' => (int) $row->no_show,
                'revenue_cents' => (int) $row->revenue_cents,
            ])->values();

        $byService = Appointment::query()
            ->selectRaw('service_id, COUNT(*) as total, SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as completed, SUM(CASE WHEN status = ? THEN price_cents ELSE 0 END) as revenue_cents', [Appointment::STATUS_COMPLETED, Appointment::STATUS_COMPLETED])
            ->whereDate('date', '>=', $from)
            ->whereDate('date', '<=', $to)
            ->groupBy('service_id')
            ->with('service:id,name')
            ->orderByDesc('completed')
            ->get()
            ->map(fn ($row) => [
                'service_id' => $row->service_id,
                'service_name' => $row->service?->name ?? 'Servicio',
                'total' => (int) $row->total,
                'completed' => (int) $row->completed,
                'revenue_cents' => (int) $row->revenue_cents,
            ])->values();

        $byDay = Appointment::query()
            ->selectRaw('date, COUNT(*) as total, SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as completed, SUM(CASE WHEN status = ? THEN price_cents ELSE 0 END) as revenue_cents', [Appointment::STATUS_COMPLETED, Appointment::STATUS_COMPLETED])
            ->whereDate('date', '>=', $from)
            ->whereDate('date', '<=', $to)
            ->groupBy('date')
            ->orderBy('date')
            ->get()
            ->map(fn ($row) => [
                'date' => (string) $row->date,
                'total' => (int) $row->total,
                'completed' => (int) $row->completed,
                'revenue_cents' => (int) $row->revenue_cents,
            ])->values();

        $orderBase = Order::query()->whereDate('created_at', '>=', $from)->whereDate('created_at', '<=', $to);
        $orders = [
            'total' => (clone $orderBase)->count(),
            'pending' => (clone $orderBase)->where('status', Order::STATUS_PENDING)->count(),
            'ready' => (clone $orderBase)->where('status', Order::STATUS_READY)->count(),
            'delivered' => (clone $orderBase)->where('status', Order::STATUS_DELIVERED)->count(),
            'cancelled' => (clone $orderBase)->where('status', Order::STATUS_CANCELLED)->count(),
            // Ingreso = lo cobrado (entregado). Lo listo para retirar todavía no se pagó y puede
            // cancelarse: va aparte, como "por cobrar".
            'revenue_cents' => (int) (clone $orderBase)->where('status', Order::STATUS_DELIVERED)->sum('total_cents'),
            'delivered_revenue_cents' => (int) (clone $orderBase)->where('status', Order::STATUS_DELIVERED)->sum('total_cents'),
            'to_collect_cents' => (int) (clone $orderBase)->where('status', Order::STATUS_READY)->sum('total_cents'),
        ];

        $products = \App\Models\Product::query()->get(['id','name','sku','stock','reorder_point','cost_cents','price_cents','is_active']);
        $inventory = [
            'total_products' => $products->count(),
            'active_products' => $products->where('is_active', true)->count(),
            'low_stock_count' => $products->where('is_active', true)->filter(fn($p) => (int)$p->stock <= (int)$p->reorder_point)->count(),
            'inventory_cost_cents' => (int) $products->sum(fn($p) => max(0,(int)$p->stock) * max(0,(int)$p->cost_cents)),
            'inventory_retail_cents' => (int) $products->sum(fn($p) => max(0,(int)$p->stock) * max(0,(int)$p->price_cents)),
            'low_stock' => $products->where('is_active', true)->filter(fn($p) => (int)$p->stock <= (int)$p->reorder_point)
                ->sortBy('stock')->take(12)->map(fn($p) => [
                    'id' => $p->id, 'name' => $p->name, 'sku' => $p->sku, 'stock' => (int)$p->stock,
                    'reorder_point' => (int)$p->reorder_point, 'cost_cents' => (int)$p->cost_cents,
                ])->values(),
        ];

        return response()->json([
            'period' => ['from' => $from, 'to' => $to],
            'appointments' => $appointments,
            'orders' => $orders,
            'inventory' => $inventory,
            'totals' => [
                'revenue_cents' => $appointments['revenue_cents'] + $orders['revenue_cents'],
                'appointments_completed' => $appointments['completed'],
                'orders_fulfilled' => $orders['ready'] + $orders['delivered'],
            ],
            'by_barber' => $byBarber,
            'by_service' => $byService,
            'by_day' => $byDay,
        ]);
    }
}
