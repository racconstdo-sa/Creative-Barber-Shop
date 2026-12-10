<?php

namespace App\Http\Controllers\Admin;

use App\Services\MessageTemplates;
use App\Models\Coupon;
use App\Models\InventoryMovement;
use App\Models\Order;
use App\Models\Product;
use App\Services\NotificationLogService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class OrderController extends AdminController
{
    public function index(Request $request)
    {
        $data = $request->validate([
            'status' => ['nullable', 'string', 'in:pending,ready,delivered,cancelled'],
            'q' => ['nullable', 'string', 'max:100'],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        // latest() solo por fecha empata entre pedidos del mismo segundo; el id desempata y
        // evita que una tanda repita o salte pedidos al paginar.
        $query = Order::with('items')->latest()->orderByDesc('id');

        if (! empty($data['status'])) {
            $query->where('status', $data['status']);
        }

        // Mismo criterio que el buscador global: código, nombre o correo; y el teléfono por sus
        // dígitos (desde 4), sin importar cómo se haya escrito.
        $q = trim((string) ($data['q'] ?? ''));
        if ($q !== '') {
            $digits = preg_replace('/\D+/', '', $q);
            $query->where(function ($w) use ($q, $digits) {
                $like = '%' . addcslashes($q, '%_\\') . '%';
                $w->where('code', 'like', $like)
                    ->orWhere('customer_name', 'like', $like)
                    ->orWhere('customer_email', 'like', $like);
                if (strlen($digits) >= 4) {
                    $w->orWhereRaw("REPLACE(REPLACE(REPLACE(customer_phone, ' ', ''), '-', ''), '+', '') LIKE ?", ['%' . $digits . '%']);
                }
            });
        }

        $orders = $query->paginate((int) ($data['per_page'] ?? 20));

        return response()->json([
            'data' => collect($orders->items())->map->toAdminArray()->values(),
            'meta' => [
                'current_page' => $orders->currentPage(),
                'last_page' => $orders->lastPage(),
                'per_page' => $orders->perPage(),
                'total' => $orders->total(),
            ],
            'summary' => [
                'pending' => Order::where('status', Order::STATUS_PENDING)->count(),
                'ready' => Order::where('status', Order::STATUS_READY)->count(),
                'delivered' => Order::where('status', Order::STATUS_DELIVERED)->count(),
                'cancelled' => Order::where('status', Order::STATUS_CANCELLED)->count(),
            ],
        ]);
    }

    public function updateStatus(Request $request, Order $order)
    {
        $data = $request->validate([
            'status' => ['required', 'string', 'in:pending,ready,delivered,cancelled'],
            // Se paga al retirar: al entregar se registra cómo (para la caja del día).
            'payment_method' => ['nullable', 'string', 'in:cash,card,transfer'],
            // Con tarjeta o transferencia se anota el n.º de comprobante para poder conciliar.
            'payment_reference' => ['nullable', 'string', 'max:60'],
        ], [
            'payment_reference.max' => 'El número de comprobante no puede tener más de 60 caracteres.',
        ]);

        $next = $data['status'];
        $current = $order->status;

        $allowed = [
            Order::STATUS_PENDING => [Order::STATUS_READY, Order::STATUS_CANCELLED],
            Order::STATUS_READY => [Order::STATUS_DELIVERED],
            Order::STATUS_DELIVERED => [],
            Order::STATUS_CANCELLED => [],
        ];

        if ($next === $current) {
            return response()->json([
                'message' => 'El pedido ya está en ese estado.',
                'order' => $order->load('items')->toAdminArray(),
            ]);
        }

        if (! in_array($next, $allowed[$current] ?? [], true)) {
            throw ValidationException::withMessages([
                'status' => "No se puede mover un pedido de '{$current}' a '{$next}'.",
            ]);
        }

        $paymentMethod = $data['payment_method'] ?? 'cash';
        $paymentReference = trim((string) ($data['payment_reference'] ?? '')) ?: null;

        if ($next === Order::STATUS_DELIVERED && in_array($paymentMethod, ['card', 'transfer'], true) && $paymentReference === null) {
            throw ValidationException::withMessages([
                'payment_reference' => $paymentMethod === 'card'
                    ? 'Anotá el número de autorización del voucher de la tarjeta.'
                    : 'Anotá el número de la transferencia.',
            ]);
        }

        // En efectivo no hay comprobante que guardar.
        if ($paymentMethod === 'cash') {
            $paymentReference = null;
        }

        $before = $order->status;
        DB::transaction(function () use ($order, $next, $allowed, $paymentMethod, $paymentReference) {
            $locked = Order::with('items')->whereKey($order->getKey())->lockForUpdate()->firstOrFail();
            $current = $locked->status;

            if (! in_array($next, $allowed[$current] ?? [], true)) {
                throw ValidationException::withMessages([
                    'status' => "No se puede mover un pedido de '{$current}' a '{$next}'.",
                ]);
            }

            $locked->update(['status' => $next] + ($next === Order::STATUS_DELIVERED ? [
                'payment_method' => $paymentMethod,
                'payment_reference' => $paymentReference,
                'paid_at' => now(),
            ] : []));

            // Cancelar un pedido que aún no se preparó devuelve los productos al stock.
            if ($next === Order::STATUS_CANCELLED) {
                if ($locked->coupon_id) {
                    Coupon::where('id', $locked->coupon_id)->where('used_count', '>', 0)->decrement('used_count');
                }
                foreach ($locked->items as $item) {
                    if ($item->product_id) {
                        $product = Product::where('id', $item->product_id)->lockForUpdate()->first();
                        if ($product) {
                            $before = (int) $product->stock;
                            $product->increment('stock', $item->quantity);
                            InventoryMovement::create([
                                'product_id' => $product->id,
                                'user_id' => request()->user()?->id,
                                'quantity' => (int) $item->quantity,
                                'unit_cost_cents' => $product->cost_cents,
                                'stock_before' => $before,
                                'stock_after' => $before + (int) $item->quantity,
                                'type' => 'order.cancelled',
                                'reason' => 'return',
                                'reference_type' => 'order',
                                'reference_id' => $locked->id,
                                'note' => 'Devolución por cancelación de pedido ' . $locked->code,
                            ]);
                        }
                    }
                }
            }

            $order->setRawAttributes($locked->getAttributes(), true);
            $order->setRelation('items', $locked->items);
        });

        $this->audit($request, 'order.status_updated', 'order', $order->id, $order->code, ['status' => $before], ['status' => $next] + ($next === Order::STATUS_DELIVERED ? [
            'payment_method' => $order->payment_method,
            'payment_reference' => $order->payment_reference,
        ] : []));
        app(NotificationLogService::class)->log([
            'user_id' => $order->user_id,
            'type' => 'order.status_changed',
            ...NotificationLogService::customerTarget($order->customer_email, $order->customer_phone),
            'subject' => "Pedido {$order->code}: ".MessageTemplates::orderStatus($next),
            'template' => ['order.status_changed', MessageTemplates::orderVars($order) + [
                'estado_anterior' => MessageTemplates::orderStatus($before), 'estado' => MessageTemplates::orderStatus($next),
            ]],
            'related_type' => 'order',
            'related_id' => $order->id,
            'meta' => ['code' => $order->code, 'from' => $before, 'to' => $next],
        ]);
        if ($next === Order::STATUS_CANCELLED) {
            try {
                app(\App\Services\StaffAlertService::class)->orderCancelled($order);
            } catch (\Throwable $e) {
                report($e);
            }
        }

        return response()->json([
            'message' => 'Estado del pedido actualizado.',
            'order' => $order->load('items')->toAdminArray(),
        ]);
    }
}
