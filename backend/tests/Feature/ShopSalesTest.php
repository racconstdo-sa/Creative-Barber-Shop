<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\Product;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ShopSalesTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
    }

    private function order(int $quantity): Order
    {
        $product = Product::where('slug', 'pomada-mate')->firstOrFail();
        $code = $this->postJson('/api/orders', [
            'customer_name' => 'Luis',
            'customer_phone' => '4444 0000',
            'items' => [['product_id' => $product->id, 'quantity' => $quantity]],
        ])->assertCreated()->json('order.code');

        return Order::where('code', $code)->firstOrFail();
    }

    public function test_lists_only_delivered_orders_with_payment_and_month_summary(): void
    {
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());

        $pending = $this->order(1);
        $sold = $this->order(2);
        $this->patchJson("/api/admin/orders/{$sold->id}/status", ['status' => 'ready'])->assertOk();
        $this->patchJson("/api/admin/orders/{$sold->id}/status", [
            'status' => 'delivered', 'payment_method' => 'card', 'payment_reference' => 'AUT-778',
        ])->assertOk();

        $response = $this->getJson('/api/admin/sales')->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.code', $sold->code)
            ->assertJsonPath('data.0.units', 2)
            ->assertJsonPath('data.0.payment_method', 'card')
            ->assertJsonPath('data.0.payment_reference', 'AUT-778')
            ->assertJsonPath('data.0.items.0.quantity', 2)
            ->assertJsonPath('summary.sales', 1)
            ->assertJsonPath('summary.units', 2)
            ->assertJsonPath('summary.total_cents', $sold->fresh()->total_cents);

        $this->assertNotContains($pending->code, collect($response->json('data'))->pluck('code'));
    }

    public function test_clients_cannot_see_sales(): void
    {
        Sanctum::actingAs(User::where('email', 'cliente@creativebarbershop.test')->firstOrFail());

        $this->getJson('/api/admin/sales')->assertForbidden();
    }
}
