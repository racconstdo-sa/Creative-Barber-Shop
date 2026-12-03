<?php

namespace App\Http\Controllers\Admin;

use App\Models\Product;
use App\Models\Setting;
use Illuminate\Http\Request;

class ProductController extends AdminController
{
    public function index()
    {
        $products = Product::orderBy('sort')->orderBy('name')->get();

        return response()->json([
            'data' => $products->map->toAdminArray()->values(),
            'shop' => $this->shopState(),
        ]);
    }

    /** Interruptor global: enciende o apaga la tienda completa (página, inicio, menú y pedidos). */
    public function updateShop(Request $request)
    {
        $data = $request->validate(['enabled' => ['required', 'boolean']]);

        $before = $this->shopState();
        Setting::setShopEnabled((bool) $data['enabled']);
        $after = $this->shopState();
        $this->audit($request, $data['enabled'] ? 'shop.enabled' : 'shop.disabled', 'setting', null, 'shop', $before, $after);

        return response()->json([
            'message' => $data['enabled'] ? 'Tienda habilitada.' : 'Tienda deshabilitada: ya no aparece en el sitio ni recibe pedidos.',
            'shop' => $after,
        ]);
    }

    /** Saca un producto del archivo. Vuelve oculto, con el mismo stock que tenía. */
    public function restore(Request $request, Product $product)
    {
        if (! $product->archived_at) {
            return response()->json(['message' => 'El producto no está archivado.'], 422);
        }

        $before = $product->toAdminArray();
        $product->update(['archived_at' => null, 'is_active' => false]);
        $this->audit($request, 'product.restored', 'product', $product->id, $product->name, $before, $product->toAdminArray());

        return response()->json([
            'message' => 'Producto restaurado. Quedó oculto: publicalo cuando esté listo.',
            'data' => $product->toAdminArray(),
        ]);
    }

    private function shopState(): array
    {
        return [
            'enabled' => Setting::shopEnabled(),
            'available' => Setting::shopAvailable(),
            'visible_products' => Product::visible()->count(),
        ];
    }

    public function store(Request $request)
    {
        $data = $this->validated($request);
        // Un producto nuevo arranca sin stock: se carga desde Compras.
        $data['stock'] = 0;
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
        if ($product->archived_at && $data['is_active']) {
            return response()->json([
                'message' => 'El producto está archivado. Restauralo antes de publicarlo.',
                'errors' => ['is_active' => ['El producto está archivado. Restauralo antes de publicarlo.']],
            ], 422);
        }

        $before = $product->toAdminArray();
        $product->update($data);
        $product->refresh();
        $this->audit($request, 'product.updated', 'product', $product->id, $product->name, $before, $product->toAdminArray());

        return response()->json([
            'message' => 'Producto actualizado.',
            'data' => $product->toAdminArray(),
        ]);
    }

    public function destroy(Request $request, Product $product)
    {
        $before = $product->toAdminArray();
        // El stock no se toca: solo cambia con compras y ventas.
        $product->update(['is_active' => false, 'archived_at' => now()]);
        $this->audit($request, 'product.archived', 'product', $product->id, $product->name, $before, $product->fresh()->toAdminArray());

        return $this->archived('Producto archivado: ya no aparece en la tienda, pero sus pedidos y su stock quedan registrados.');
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
            'reorder_point' => ['nullable', 'integer', 'min:0', 'max:100000'],
            'is_active' => ['sometimes', 'boolean'],
            'sort' => ['nullable', 'integer', 'min:0', 'max:9999'],
        ]);
    }
}
