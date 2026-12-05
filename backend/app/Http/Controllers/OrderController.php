<?php

namespace App\Http\Controllers;

use App\Services\MessageTemplates;
use App\Rules\GuatemalaPhone;
use App\Models\Coupon;
use App\Models\InventoryMovement;
use App\Models\Order;
use App\Models\Product;
use App\Models\Setting;
use App\Services\NotificationLogService;
use App\Services\StaffAlertService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class OrderController extends Controller
{
    public function store(Request $request)
    {
        if (! Setting::shopEnabled()) {
            throw ValidationException::withMessages(['items' => 'La tienda no está recibiendo pedidos por ahora.']);
        }

        $data = $request->validate([
            'customer_name' => ['required', 'string', 'max:120'],
            'customer_phone' => ['required', 'string', 'max:30', new GuatemalaPhone],
            'customer_email' => ['nullable', 'email', 'max:190'],
            'notes' => ['nullable', 'string', 'max:500'],
            'coupon_code' => ['nullable', 'string', 'max:40'],
            'items' => ['required', 'array', 'min:1', 'max:20'],
            'items.*.product_id' => ['required', 'integer', 'exists:products,id'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:20'],
        ]);

        $order = DB::transaction(function () use ($data, $request) {
            $subtotal = 0;
            $lines = [];
            $movements = [];

            foreach ($data['items'] as $item) {
                $product = Product::visible()->lockForUpdate()->find($item['product_id']);

                if (! $product) {
                    throw ValidationException::withMessages(['items' => 'Un producto ya no está disponible.']);
                }

                if ($product->stock < $item['quantity']) {
                    throw ValidationException::withMessages([
                        'items' => "Solo quedan {$product->stock} de {$product->name}.",
                    ]);
                }

                $lineTotal = $product->price_cents * $item['quantity'];
                $subtotal += $lineTotal;

                $lines[] = [
                    'product_id' => $product->id,
                    'name' => $product->name,
                    'unit_price_cents' => $product->price_cents,
                    'quantity' => $item['quantity'],
                    'line_total_cents' => $lineTotal,
                ];

                $stockBefore = (int) $product->stock;
                $product->decrement('stock', $item['quantity']);
                $movements[] = [
                    'product_id' => $product->id,
                    'quantity' => (int) $item['quantity'],
                    'unit_cost_cents' => $product->cost_cents,
                    'stock_before' => $stockBefore,
                ];
            }

            $coupon = null;
            $discount = 0;
            $couponCode = strtoupper(trim((string) ($data['coupon_code'] ?? '')));
            if ($couponCode !== '') {
                $coupon = Coupon::where('code', $couponCode)->lockForUpdate()->first();
                if (! $coupon) {
                    throw ValidationException::withMessages(['coupon_code' => 'Ese cupón no existe.']);
                }
                [$ok, $msg] = $coupon->isCurrentlyValidFor($subtotal);
                if (! $ok) {
                    throw ValidationException::withMessages(['coupon_code' => $msg]);
                }
                $discount = $coupon->discountFor($subtotal);
                $coupon->increment('used_count');
            }

            $total = max(0, $subtotal - $discount);
            $order = Order::create([
                'user_id' => auth('sanctum')->id(),
                'coupon_id' => $coupon?->id,
                'coupon_code' => $coupon?->code,
                'customer_name' => $data['customer_name'],
                'customer_phone' => $data['customer_phone'],
                'customer_email' => $data['customer_email'] ?? null,
                'notes' => $data['notes'] ?? null,
                'subtotal_cents' => $subtotal,
                'discount_cents' => $discount,
                'total_cents' => $total,
                'status' => Order::STATUS_PENDING,
            ]);

            $order->items()->createMany($lines);

            // Los movimientos se registran ya ligados al pedido (antes se buscaban
            // después por usuario y producto, y dos pedidos simultáneos se podían cruzar).
            foreach ($movements as $movement) {
                InventoryMovement::create([
                    'product_id' => $movement['product_id'],
                    'user_id' => auth('sanctum')->id(),
                    'quantity' => -1 * $movement['quantity'],
                    'unit_cost_cents' => $movement['unit_cost_cents'],
                    'stock_before' => $movement['stock_before'],
                    'stock_after' => max(0, $movement['stock_before'] - $movement['quantity']),
                    'type' => 'order.created',
                    'reason' => 'sale',
                    'reference_type' => 'order',
                    'reference_id' => $order->id,
                    'note' => 'Reserva por pedido '.$order->code,
                ]);
            }

            return $order;
        });

        $order->load('items');
        app(NotificationLogService::class)->log([
            'user_id' => $order->user_id,
            'type' => 'order.created',
            ...NotificationLogService::customerTarget($order->customer_email, $order->customer_phone),
            'subject' => 'Pedido recibido ' . $order->code,
            'template' => ['order.created', MessageTemplates::orderVars($order)],
            'related_type' => 'order',
            'related_id' => $order->id,
            'meta' => ['code' => $order->code, 'status' => $order->status, 'total_cents' => $order->total_cents],
        ]);
        $this->alertStaff($order);

        return response()->json([
            'message' => 'Pedido recibido. Te avisamos cuando esté listo para recoger.',
            'order' => $order->toPublicArray(),
        ], 201);
    }

    /** Aviso de pedido nuevo y, si alguna venta dejó poco stock, de stock bajo. */
    private function alertStaff(Order $order): void
    {
        try {
            $alerts = app(StaffAlertService::class);
            $alerts->orderCreated($order);
            InventoryMovement::with('product')
                ->where('reference_type', 'order')->where('reference_id', $order->id)->where('type', 'order.created')
                ->get()
                ->each(fn (InventoryMovement $movement) => $movement->product
                    && $alerts->stockChanged($movement->product, (int) $movement->stock_before, (int) $movement->stock_after));
        } catch (\Throwable $e) {
            report($e); // un aviso nunca debe romper un pedido
        }
    }

    public function show(string $code)
    {
        $order = Order::with('items')
            ->where('code', strtoupper(trim($code)))
            ->firstOrFail();

        return response()->json(['order' => $order->toPublicArray()]);
    }

    public function validateCoupon(Request $request)
    {
        $data = $request->validate([
            'code' => ['required', 'string', 'max:40'],
            'subtotal_cents' => ['required', 'integer', 'min:0'],
        ]);

        $coupon = Coupon::where('code', strtoupper(trim($data['code'])))->first();
        if (! $coupon) {
            return response()->json(['valid' => false, 'message' => 'Ese cupón no existe.'], 422);
        }
        [$ok, $msg] = $coupon->isCurrentlyValidFor((int) $data['subtotal_cents']);
        if (! $ok) {
            return response()->json(['valid' => false, 'message' => $msg], 422);
        }
        $discount = $coupon->discountFor((int) $data['subtotal_cents']);
        return response()->json([
            'valid' => true,
            'coupon' => ['code' => $coupon->code, 'name' => $coupon->name, 'type' => $coupon->type, 'value' => $coupon->value],
            'discount_cents' => $discount,
            'total_cents' => max(0, (int) $data['subtotal_cents'] - $discount),
        ]);
    }
}
