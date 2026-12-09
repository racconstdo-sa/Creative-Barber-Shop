<?php

namespace App\Http\Controllers\Admin;

use App\Models\InventoryMovement;
use App\Models\Product;
use App\Models\Purchase;
use App\Models\PurchaseItem;
use App\Services\ImageOptimizer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

/**
 * Compras de la tienda. Es la única forma de sumar stock: cada línea suma
 * su cantidad al producto y deja un movimiento de inventario tipo "purchase".
 * Las ventas (pedidos) lo descuentan.
 */
class PurchaseController extends AdminController
{
    public function index(Request $request)
    {
        $data = $request->validate([
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
            'page' => ['nullable', 'integer', 'min:1'],
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:date_from'],
            'product_id' => ['nullable', 'integer'],
            'q' => ['nullable', 'string', 'max:100'],
        ], [
            'date_to.after_or_equal' => 'La fecha "hasta" no puede ser anterior a la fecha "desde".',
        ]);

        // Filtros: fecha de compra, producto comprado y texto (documento o proveedor).
        $filtered = Purchase::query()
            ->when($data['date_from'] ?? null, fn ($q, $from) => $q->whereDate('purchased_at', '>=', $from))
            ->when($data['date_to'] ?? null, fn ($q, $to) => $q->whereDate('purchased_at', '<=', $to))
            ->when($data['product_id'] ?? null, fn ($q, $id) => $q->whereHas('items', fn ($i) => $i->where('product_id', $id)))
            ->when(trim($data['q'] ?? ''), function ($q, $text) {
                $like = '%'.addcslashes($text, '%_\\').'%';
                $q->where(fn ($w) => $w->where('document_number', 'like', $like)->orWhere('supplier', 'like', $like));
            });

        $page = (clone $filtered)->with(['items.product:id,name', 'user:id,name'])
            ->latest('purchased_at')
            ->latest('id')
            ->paginate($data['per_page'] ?? 20);

        return response()->json([
            'data' => $page->getCollection()->map->toAdminArray()->values(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
            // Totales de todo lo filtrado (no solo de la página).
            'summary' => [
                'purchases' => $page->total(),
                'units' => (int) PurchaseItem::whereIn('purchase_id', (clone $filtered)->select('id'))->sum('quantity'),
                'total_cost_cents' => (int) (clone $filtered)->sum('total_cost_cents'),
            ],
        ]);
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'document_number' => ['required', 'string', 'max:60'],
            'supplier' => ['nullable', 'string', 'max:120'],
            'purchased_at' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
            'note' => ['nullable', 'string', 'max:500'],
            'document' => ['nullable', 'file', 'mimes:pdf,jpg,jpeg,png,webp', 'max:5120'],
            'items' => ['required', 'array', 'min:1', 'max:50'],
            'items.*.product_id' => ['required', 'integer', 'distinct', 'exists:products,id'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:100000'],
            'items.*.unit_cost_cents' => ['nullable', 'integer', 'min:0', 'max:5000000'],
        ], [
            'items.required' => 'Agregá al menos un producto a la compra.',
            'items.*.product_id.distinct' => 'Un producto aparece dos veces en la compra.',
            'items.*.quantity.min' => 'La cantidad comprada debe ser al menos 1.',
            'document.mimes' => 'El documento debe ser PDF o imagen (JPG, PNG, WEBP).',
            'document.max' => 'El documento no puede pesar más de 5 MB.',
            'purchased_at.before_or_equal' => 'La fecha de compra no puede ser futura.',
        ]);

        $file = $request->file('document');
        // Las fotos de facturas se achican (con más resolución para que se lea la letra chica);
        // los PDF se guardan tal cual.
        $stored = $file ? app(ImageOptimizer::class)->store($file, 'purchases', 'local', ImageOptimizer::FORMAT_WEBP, 2600) : null;
        $path = $stored['path'] ?? null;
        $documentName = null;
        if ($file) {
            $documentName = $file->getClientOriginalName();
            if ($stored['optimized']) {
                $documentName = preg_replace('/\.[^.]+$/', '', $documentName).'.webp';
            }
            $documentName = mb_substr($documentName, 0, 190);
        }

        try {
            $purchase = DB::transaction(function () use ($data, $request, $path, $documentName) {
                $purchase = Purchase::create([
                    'document_number' => trim($data['document_number']),
                    'supplier' => $data['supplier'] ?? null,
                    'purchased_at' => $data['purchased_at'],
                    'document_path' => $path,
                    'document_name' => $documentName,
                    'note' => $data['note'] ?? null,
                    'user_id' => $request->user()?->id,
                ]);

                $total = 0;
                $alerts = [];
                foreach ($data['items'] as $line) {
                    $product = Product::lockForUpdate()->findOrFail($line['product_id']);
                    $quantity = (int) $line['quantity'];
                    $unitCost = array_key_exists('unit_cost_cents', $line) && $line['unit_cost_cents'] !== null
                        ? (int) $line['unit_cost_cents']
                        : (int) $product->cost_cents;
                    $lineTotal = $unitCost * $quantity;
                    $total += $lineTotal;

                    $purchase->items()->create([
                        'product_id' => $product->id,
                        'quantity' => $quantity,
                        'unit_cost_cents' => $unitCost,
                        'line_total_cents' => $lineTotal,
                    ]);

                    $before = (int) $product->stock;
                    // El costo del producto pasa a ser el de la última compra.
                    $previousCost = (int) $product->cost_cents;
                    $product->update(['stock' => $before + $quantity, 'cost_cents' => $unitCost]);
                    if ($product->hasPriceAlert()) {
                        $alerts[] = [
                            'product_id' => $product->id,
                            'name' => $product->name,
                            'price_cents' => (int) $product->price_cents,
                            'cost_cents' => $unitCost,
                            'previous_cost_cents' => $previousCost,
                        ];
                    }

                    InventoryMovement::create([
                        'product_id' => $product->id,
                        'user_id' => $request->user()?->id,
                        'quantity' => $quantity,
                        'unit_cost_cents' => $unitCost,
                        'stock_before' => $before,
                        'stock_after' => $before + $quantity,
                        'type' => 'purchase',
                        'reason' => 'purchase',
                        'reference_type' => 'purchase',
                        'reference_id' => $purchase->id,
                        'note' => 'Compra '.$purchase->document_number,
                    ]);
                }

                $purchase->update(['total_cost_cents' => $total]);

                return [$purchase, $alerts];
            });
            [$purchase, $priceAlerts] = $purchase;
        } catch (\Throwable $e) {
            // Solo si el archivo es de esta compra: uno idéntico ya guardado lo usa otra.
            if ($path && $stored['created']) {
                Storage::disk('local')->delete($path);
            }
            throw $e;
        }

        $purchase->load(['items.product:id,name', 'user:id,name']);
        $this->audit($request, 'purchase.created', 'purchase', $purchase->id, $purchase->document_number, null, $purchase->toAdminArray());

        $message = 'Compra registrada: se sumaron '.$purchase->items->sum('quantity').' unidad(es) al stock.';
        if ($priceAlerts) {
            $message .= ' Ojo: '.count($priceAlerts).' producto(s) quedaron con costo igual o mayor al precio de venta.';
        }

        return response()->json([
            'message' => $message,
            'data' => $purchase->toAdminArray(),
            // Productos cuyo precio de venta hay que revisar (costo >= precio).
            'price_alerts' => $priceAlerts,
        ], 201);
    }

    public function document(Purchase $purchase)
    {
        if (! $purchase->document_path || ! Storage::disk('local')->exists($purchase->document_path)) {
            return response()->json(['message' => 'Esta compra no tiene documento adjunto.'], 404);
        }

        return Storage::disk('local')->download($purchase->document_path, $purchase->document_name ?: 'compra-'.$purchase->id);
    }
}
