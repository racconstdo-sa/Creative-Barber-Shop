<?php

namespace App\Http\Controllers\Admin;

use App\Models\InventoryMovement;
use App\Models\Product;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class InventoryMovementController extends AdminController
{
    public function index(Request $request)
    {
        $data = $request->validate([
            'product_id' => ['nullable', 'integer', 'exists:products,id'],
            'type' => ['nullable', 'string', 'max:40'],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $query = InventoryMovement::query()->with(['product:id,name,sku', 'user:id,name'])->latest('id');
        if (!empty($data['product_id'])) $query->where('product_id', $data['product_id']);
        if (!empty($data['type'])) $query->where('type', $data['type']);
        $p = $query->paginate($data['per_page'] ?? 25);

        return response()->json([
            'data' => $p->getCollection()->map(fn (InventoryMovement $m) => $m->toAdminArray())->values(),
            'meta' => ['current_page' => $p->currentPage(), 'last_page' => $p->lastPage(), 'per_page' => $p->perPage(), 'total' => $p->total()],
        ]);
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'product_id' => ['required', 'integer', 'exists:products,id'],
            'quantity' => ['required', 'integer', 'not_in:0'],
            'unit_cost_cents' => ['nullable', 'integer', 'min:0'],
            'reason' => ['required', Rule::in(['purchase', 'adjustment', 'damage', 'return', 'count', 'initial', 'other'])],
            'note' => ['nullable', 'string', 'max:180'],
        ]);

        $movement = DB::transaction(function () use ($data, $request) {
            $product = Product::where('id', $data['product_id'])->lockForUpdate()->firstOrFail();
            $before = (int) $product->stock;
            $after = $before + (int) $data['quantity'];
            if ($after < 0) {
                abort(response()->json(['message' => 'El ajuste dejaría el stock en negativo.'], 422));
            }
            $product->update(['stock' => $after]);
            $movement = InventoryMovement::create([
                'product_id' => $product->id,
                'user_id' => $request->user()?->id,
                'quantity' => (int) $data['quantity'],
                'unit_cost_cents' => $data['unit_cost_cents'] ?? $product->cost_cents,
                'stock_before' => $before,
                'stock_after' => $after,
                'type' => 'admin.adjustment',
                'reason' => $data['reason'],
                'reference_type' => 'product',
                'reference_id' => $product->id,
                'note' => $data['note'] ?? null,
                'meta' => ['source' => 'admin'],
            ]);
            $this->audit($request, 'inventory.adjusted', 'product', $product->id, $product->name,
                ['stock' => $before], ['stock' => $after, 'quantity' => (int) $data['quantity'], 'reason' => $data['reason']]);
            return $movement->load(['product:id,name,sku', 'user:id,name']);
        });

        return response()->json(['message' => 'Movimiento de inventario registrado.', 'data' => $movement->toAdminArray()], 201);
    }
}
