<?php

namespace Tests\Feature;

use App\Models\Product;
use App\Models\Purchase;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PurchaseTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
    }

    public function test_purchase_adds_stock_records_document_and_movement(): void
    {
        Storage::fake('local');
        $pomada = Product::where('slug', 'pomada-mate')->firstOrFail();
        $gorra = Product::where('slug', 'gorra-creative')->firstOrFail();
        [$pomadaStock, $gorraStock] = [$pomada->stock, $gorra->stock];

        $response = $this->post('/api/admin/purchases', [
            'document_number' => 'FAC-001',
            'supplier' => 'Distribuidora X',
            'purchased_at' => now()->toDateString(),
            'document' => UploadedFile::fake()->create('factura.pdf', 120, 'application/pdf'),
            'items' => [
                ['product_id' => $pomada->id, 'quantity' => 10, 'unit_cost_cents' => 4500],
                ['product_id' => $gorra->id, 'quantity' => 3],
            ],
        ], ['Accept' => 'application/json'])->assertCreated();

        $this->assertSame($pomadaStock + 10, $pomada->fresh()->stock);
        $this->assertSame($gorraStock + 3, $gorra->fresh()->stock);
        $this->assertSame(4500, $pomada->fresh()->cost_cents);

        $purchase = Purchase::findOrFail($response->json('data.id'));
        Storage::disk('local')->assertExists($purchase->document_path);
        $this->assertSame(10 * 4500 + 3 * $gorra->cost_cents, $purchase->total_cost_cents);
        $this->assertDatabaseHas('inventory_movements', [
            'product_id' => $pomada->id, 'type' => 'purchase', 'quantity' => 10,
            'reference_type' => 'purchase', 'reference_id' => $purchase->id,
        ]);

        $this->get("/api/admin/purchases/{$purchase->id}/document")->assertOk();
        $this->getJson('/api/admin/purchases')->assertOk()->assertJsonPath('data.0.document_number', 'FAC-001');
    }

    public function test_purchase_requires_document_number_and_items(): void
    {
        $this->postJson('/api/admin/purchases', ['purchased_at' => now()->toDateString(), 'items' => []])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['document_number', 'items']);
    }

    public function test_product_stock_cannot_be_edited_and_new_products_start_at_zero(): void
    {
        $product = Product::where('slug', 'pomada-mate')->firstOrFail();
        $stock = $product->stock;

        $this->putJson("/api/admin/products/{$product->id}", [
            'name' => $product->name,
            'price_cents' => $product->price_cents,
            'category' => $product->category,
            'stock' => $stock + 500,
        ])->assertOk();
        $this->assertSame($stock, $product->fresh()->stock);

        $created = $this->postJson('/api/admin/products', [
            'name' => 'Cera nueva',
            'price_cents' => 9000,
            'category' => 'cuidado',
            'stock' => 99,
        ])->assertCreated();
        $this->assertSame(0, $created->json('data.stock'));
    }

    public function test_manual_inventory_adjustments_are_gone(): void
    {
        $product = Product::where('slug', 'pomada-mate')->firstOrFail();

        $this->postJson('/api/admin/inventory-movements', [
            'product_id' => $product->id, 'quantity' => 5, 'reason' => 'adjustment',
        ])->assertStatus(405);
    }

    public function test_sales_discount_stock_bought_in_a_purchase(): void
    {
        $product = Product::where('slug', 'pomada-mate')->firstOrFail();
        $stock = $product->stock;

        $this->postJson('/api/admin/purchases', [
            'document_number' => 'FAC-002',
            'purchased_at' => now()->toDateString(),
            'items' => [['product_id' => $product->id, 'quantity' => 4]],
        ])->assertCreated();

        $this->postJson('/api/orders', [
            'customer_name' => 'Cliente',
            'customer_phone' => '5555 1234',
            'items' => [['product_id' => $product->id, 'quantity' => 3]],
        ])->assertCreated();

        $this->assertSame($stock + 4 - 3, $product->fresh()->stock);
    }

    public function test_purchase_above_sale_price_raises_price_alert(): void
    {
        $product = Product::where('slug', 'pomada-mate')->firstOrFail();
        $product->update(['price_cents' => 10000, 'cost_cents' => 6000]);

        $response = $this->postJson('/api/admin/purchases', [
            'document_number' => 'FAC-003',
            'purchased_at' => now()->toDateString(),
            'items' => [['product_id' => $product->id, 'quantity' => 2, 'unit_cost_cents' => 12000]],
        ])->assertCreated();

        $response->assertJsonPath('price_alerts.0.product_id', $product->id)
            ->assertJsonPath('price_alerts.0.cost_cents', 12000)
            ->assertJsonPath('price_alerts.0.previous_cost_cents', 6000);

        $row = collect($this->getJson('/api/admin/products')->json('data'))->firstWhere('id', $product->id);
        $this->assertTrue($row['price_alert']);
        $this->assertContains($product->id, collect($this->getJson('/api/admin/dashboard')->json('alerts.price_alerts'))->pluck('id')->all());

        // Al subir el precio por encima del costo, la alerta desaparece.
        $this->putJson("/api/admin/products/{$product->id}", [
            'name' => $product->name,
            'price_cents' => 15000,
            'category' => $product->category,
        ])->assertOk()->assertJsonPath('data.price_alert', false);
    }

    public function test_purchase_below_sale_price_has_no_alert(): void
    {
        $product = Product::where('slug', 'pomada-mate')->firstOrFail();
        $product->update(['price_cents' => 10000]);

        $this->postJson('/api/admin/purchases', [
            'document_number' => 'FAC-004',
            'purchased_at' => now()->toDateString(),
            'items' => [['product_id' => $product->id, 'quantity' => 1, 'unit_cost_cents' => 5000]],
        ])->assertCreated()->assertJsonCount(0, 'price_alerts');
    }
}
