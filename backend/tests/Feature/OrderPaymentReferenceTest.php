<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\Product;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class OrderPaymentReferenceTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
    }

    private function readyOrder(): Order
    {
        $product = Product::where('slug', 'pomada-mate')->firstOrFail();
        $code = $this->postJson('/api/orders', [
            'customer_name' => 'Luis',
            'customer_phone' => '4444 0000',
            'items' => [['product_id' => $product->id, 'quantity' => 1]],
        ])->assertCreated()->json('order.code');

        $order = Order::where('code', $code)->firstOrFail();
        $this->patchJson("/api/admin/orders/{$order->id}/status", ['status' => 'ready'])->assertOk();

        return $order;
    }

    private function deliver(Order $order, array $payment): \Illuminate\Testing\TestResponse
    {
        return $this->patchJson("/api/admin/orders/{$order->id}/status", ['status' => 'delivered'] + $payment);
    }

    public function test_transfer_and_card_require_a_reference(): void
    {
        $order = $this->readyOrder();

        $this->deliver($order, ['payment_method' => 'transfer'])
            ->assertUnprocessable()
            ->assertJsonPath('errors.payment_reference.0', 'Anotá el número de la transferencia.');

        $this->deliver($order, ['payment_method' => 'card', 'payment_reference' => '   '])
            ->assertUnprocessable()
            ->assertJsonPath('errors.payment_reference.0', 'Anotá el número de autorización del voucher de la tarjeta.');

        $this->assertSame('ready', $order->fresh()->status);
    }

    public function test_reference_is_saved_and_shown_in_admin_and_cash(): void
    {
        $order = $this->readyOrder();

        $this->deliver($order, ['payment_method' => 'transfer', 'payment_reference' => ' 0012345678 '])
            ->assertOk()
            ->assertJsonPath('order.payment_method', 'transfer')
            ->assertJsonPath('order.payment_reference', '0012345678');

        $this->getJson('/api/admin/orders')
            ->assertOk()
            ->assertJsonPath('data.0.payment_reference', '0012345678');

        $this->getJson('/api/admin/cash?date='.Carbon::today()->toDateString())
            ->assertOk()
            ->assertJsonPath('orders.0.payment_reference', '0012345678');

        $csv = $this->get('/api/admin/reports/orders')->assertOk()->streamedContent();
        $this->assertStringContainsString('comprobante', $csv);
        $this->assertStringContainsString('0012345678', $csv);
    }

    public function test_cash_ignores_the_reference(): void
    {
        $order = $this->readyOrder();

        $this->deliver($order, ['payment_method' => 'cash', 'payment_reference' => 'no aplica'])
            ->assertOk()
            ->assertJsonPath('order.payment_method', 'cash')
            ->assertJsonPath('order.payment_reference', null);
    }
}
