<?php

namespace App\Http\Controllers\Admin;

use App\Models\Order;
use App\Models\OrderItem;
use Illuminate\Http\Request;

/**
 * Ventas de la tienda (Admin > Tienda): pedidos entregados y cobrados, de solo lectura.
 * Vive junto a Compras para ver qué entró y qué salió del stock sin necesitar el permiso de Pedidos.
 */
class SaleController extends AdminController
{
    public function index(Request $request)
    {
        $data = $request->validate([
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
            'page' => ['nullable', 'integer', 'min:1'],
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:date_from'],
            'product_id' => ['nullable', 'integer'],
            'payment_method' => ['nullable', 'string', 'in:cash,card,transfer'],
            'q' => ['nullable', 'string', 'max:100'],
        ], [
            'date_to.after_or_equal' => 'La fecha "hasta" no puede ser anterior a la fecha "desde".',
        ]);

        // Filtros: fecha de cobro, producto vendido, medio de pago y texto (pedido, cliente o comprobante).
        $filtered = Order::where('status', Order::STATUS_DELIVERED)
            ->when($data['date_from'] ?? null, fn ($q, $from) => $q->whereDate('paid_at', '>=', $from))
            ->when($data['date_to'] ?? null, fn ($q, $to) => $q->whereDate('paid_at', '<=', $to))
            ->when($data['product_id'] ?? null, fn ($q, $id) => $q->whereHas('items', fn ($i) => $i->where('product_id', $id)))
            ->when($data['payment_method'] ?? null, fn ($q, $method) => $q->where('payment_method', $method))
            ->when(trim($data['q'] ?? ''), function ($q, $text) {
                $like = '%'.addcslashes($text, '%_\\').'%';
                $q->where(fn ($w) => $w->where('code', 'like', $like)
                    ->orWhere('customer_name', 'like', $like)
                    ->orWhere('payment_reference', 'like', $like));
            });

        $page = (clone $filtered)->with('items')
            ->orderByDesc('paid_at')
            ->orderByDesc('id')
            ->paginate($data['per_page'] ?? 20);

        return response()->json([
            'data' => $page->getCollection()->map(fn (Order $order) => [
                'id' => $order->id,
                'code' => $order->code,
                'customer_name' => $order->customer_name,
                'paid_at' => $order->paid_at?->toIso8601String(),
                'payment_method' => $order->payment_method,
                'payment_reference' => $order->payment_reference,
                'total_cents' => (int) $order->total_cents,
                'discount_cents' => (int) $order->discount_cents,
                'units' => (int) $order->items->sum('quantity'),
                'items' => $order->items->map(fn ($item) => [
                    'id' => $item->id,
                    'product_id' => $item->product_id,
                    'name' => $item->name,
                    'quantity' => (int) $item->quantity,
                    'line_total_cents' => (int) $item->line_total_cents,
                ])->values(),
            ])->values(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
            // Totales de todo lo filtrado (no solo de la página).
            'summary' => [
                'sales' => $page->total(),
                'units' => (int) OrderItem::whereIn('order_id', (clone $filtered)->select('id'))->sum('quantity'),
                'total_cents' => (int) (clone $filtered)->sum('total_cents'),
            ],
        ]);
    }
}
