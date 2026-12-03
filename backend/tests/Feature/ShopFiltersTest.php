<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\Product;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ShopFiltersTest extends TestCase
{
    use RefreshDatabase;

    private Product $pomada;
    private Product $gorra;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
        $this->pomada = Product::where('slug', 'pomada-mate')->firstOrFail();
        $this->gorra = Product::where('slug', 'gorra-creative')->firstOrFail();
    }

    private function purchase(string $document, string $supplier, string $date, Product $product, int $quantity): void
    {
        $this->postJson('/api/admin/purchases', [
            'document_number' => $document,
            'supplier' => $supplier,
            'purchased_at' => $date,
            'items' => [['product_id' => $product->id, 'quantity' => $quantity, 'unit_cost_cents' => 1000]],
        ])->assertCreated();
    }

    private function sale(string $customer, Product $product, string $method, ?string $reference = null): Order
    {
        $code = $this->postJson('/api/orders', [
            'customer_name' => $customer,
            'customer_phone' => '4444 0000',
            'items' => [['product_id' => $product->id, 'quantity' => 1]],
        ])->assertCreated()->json('order.code');
        $order = Order::where('code', $code)->firstOrFail();
        $this->patchJson("/api/admin/orders/{$order->id}/status", ['status' => 'ready'])->assertOk();
        $this->patchJson("/api/admin/orders/{$order->id}/status", array_filter([
            'status' => 'delivered', 'payment_method' => $method, 'payment_reference' => $reference,
        ]))->assertOk();

        return $order;
    }

    public function test_purchases_filter_by_date_product_and_text_with_totals(): void
    {
        $this->purchase('FAC-100', 'Distribuidora Norte', now()->subMonths(2)->toDateString(), $this->pomada, 5);
        $this->purchase('FAC-200', 'Importadora Sur', now()->toDateString(), $this->pomada, 7);
        $this->purchase('FAC-300', 'Distribuidora Norte', now()->toDateString(), $this->gorra, 2);

        $today = now()->toDateString();

        $this->getJson("/api/admin/purchases?date_from={$today}&date_to={$today}")
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('summary.purchases', 2)
            ->assertJsonPath('summary.units', 9)
            ->assertJsonPath('summary.total_cost_cents', 9000);

        $this->getJson("/api/admin/purchases?product_id={$this->pomada->id}")
            ->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('summary.units', 12);

        $this->getJson('/api/admin/purchases?q=norte')
            ->assertOk()->assertJsonCount(2, 'data');

        $this->getJson('/api/admin/purchases?q=FAC-2')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.document_number', 'FAC-200');
    }

    public function test_sales_filter_by_method_product_and_text_with_totals(): void
    {
        $this->sale('Ana López', $this->pomada, 'cash');
        $card = $this->sale('Bruno Paz', $this->gorra, 'card', 'AUT-555');
        $this->sale('Carla Ruiz', $this->gorra, 'transfer', 'TRF-9');

        $this->getJson('/api/admin/sales?payment_method=card')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.code', $card->code)
            ->assertJsonPath('summary.sales', 1)
            ->assertJsonPath('summary.total_cents', $card->fresh()->total_cents);

        $this->getJson("/api/admin/sales?product_id={$this->gorra->id}")
            ->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('summary.units', 2);

        $this->getJson('/api/admin/sales?q=AUT-555')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/admin/sales?q=ana')->assertOk()->assertJsonCount(1, 'data');

        $tomorrow = now()->addDay()->toDateString();
        $this->getJson("/api/admin/sales?date_from={$tomorrow}")
            ->assertOk()->assertJsonCount(0, 'data')->assertJsonPath('summary.total_cents', 0);
    }

    public function test_date_range_must_be_in_order(): void
    {
        $this->getJson('/api/admin/sales?date_from=2026-12-10&date_to=2026-12-01')
            ->assertUnprocessable()
            ->assertJsonPath('errors.date_to.0', 'La fecha "hasta" no puede ser anterior a la fecha "desde".');
    }
}
