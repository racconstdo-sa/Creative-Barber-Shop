<?php

namespace App\Http\Controllers\Admin;

use App\Models\InventoryMovement;
use App\Models\Product;
use Illuminate\Http\Request;

class ProductController extends AdminController
{
    public function index()
    {
        $products = Product::orderBy('sort')->orderBy('name')->get();

        return response()->json(['data' => $products->map->toAdminArray()->values()]);
    }

    public function store(Request $request)
    {
        $data = $this->validated($request);
        $data['slug'] = $this->uniqueSlug(Product::class, $data['name']);
        $data['sort'] = $data['sort'] ?? (int) Product::max('sort') + 1;
        $data['is_active'] = $request->boolean('is_active', true);

        $product = Product::create($data);
        $this->audit($request, 'product.created', 'product', $product->id, $product->name, null, $product->toAdminArray());

        return response()->json([
            'message' => 'Producto creado.',
            'data' => $product->toAdminArray(),
        ], 201);
    }

    public function update(Request $request, Product $product)
    {
        $data = $this->validated($request);
        $data['is_active'] = $request->has('is_active') ? $request->boolean('is_active') : $product->is_active;

        $before = $product->toAdminArray();
        $beforeStock = (int) $product->stock;
        $product->update($data);
        $product->refresh();
        $afterStock = (int) $product->stock;
        if ($beforeStock !== $afterStock) {
            InventoryMovement::create([
                'product_id' => $product->id,
                'user_id' => $request->user()?->id,
                'quantity' => $afterStock - $beforeStock,
                'unit_cost_cents' => $product->cost_cents,
                'stock_before' => $beforeStock,
                'stock_after' => $afterStock,
                'type' => 'admin.adjustment',
                'reason' => 'adjustment',
                'reference_type' => 'product',
                'reference_id' => $product->id,
                'note' => 'Ajuste manual desde administración',
            ]);
        }
        $this->audit($request, 'product.updated', 'product', $product->id, $product->name, $before, $product->toAdminArray());

        return response()->json([
            'message' => 'Producto actualizado.',
            'data' => $product->toAdminArray(),
        ]);
    }

    public function destroy(Request $request, Product $product)
    {
        $before = $product->toAdminArray();
        $beforeStock = (int) $product->stock;
        $product->update(['is_active' => false, 'stock' => 0]);
        if ($beforeStock !== 0) {
            InventoryMovement::create([
                'product_id' => $product->id,
                'user_id' => $request->user()?->id,
                'quantity' => -$beforeStock,
                'unit_cost_cents' => $product->cost_cents,
                'stock_before' => $beforeStock,
                'stock_after' => 0,
                'type' => 'product.archived',
                'reason' => 'other',
                'reference_type' => 'product',
                'reference_id' => $product->id,
                'note' => 'Producto archivado desde administración',
            ]);
        }
        $this->audit($request, 'product.archived', 'product', $product->id, $product->name, $before, $product->fresh()->toAdminArray());

        return $this->archived('Producto archivado: ya no aparece en la tienda, pero sus pedidos quedan en el historial.');
    }

    private function validated(Request $request): array
    {
        $productId = $request->route('product')?->id;
        return $request->validate([
            'name' => ['required', 'string', 'max:90'],
            'sku' => ['nullable', 'string', 'max:60', 'unique:products,sku,' . ($productId ?? 'NULL') . ',id'],
            'description' => ['nullable', 'string', 'max:600'],
            'price_cents' => ['required', 'integer', 'min:0', 'max:5000000'],
            'cost_cents' => ['nullable', 'integer', 'min:0', 'max:5000000'],
            'image_url' => ['nullable', 'string', 'max:500'],
            'category' => ['required', 'string', 'max:40'],
            'supplier' => ['nullable', 'string', 'max:120'],
            'stock' => ['required', 'integer', 'min:0', 'max:100000'],
            'reorder_point' => ['nullable', 'integer', 'min:0', 'max:100000'],
            'is_active' => ['sometimes', 'boolean'],
            'sort' => ['nullable', 'integer', 'min:0', 'max:9999'],
        ]);
    }
}
