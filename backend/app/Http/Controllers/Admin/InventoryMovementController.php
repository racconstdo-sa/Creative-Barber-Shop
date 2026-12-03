<?php

namespace App\Http\Controllers\Admin;

use App\Models\InventoryMovement;
use Illuminate\Http\Request;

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
}
