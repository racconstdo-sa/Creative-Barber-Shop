<?php

namespace Tests\Feature;

use App\Models\NotificationLog;
use App\Models\Order;
use App\Models\Product;
use App\Models\User;
use App\Services\NotificationRules;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Arreglos de la revisión del 08/12/2026 (M1, M4, M5). */
class RevisionFixesTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
    }

    public function test_dashboard_low_stock_uses_each_product_reorder_point(): void
    {
        Product::query()->update(['stock' => 50, 'reorder_point' => 5]);
        Product::where('slug', 'pomada-mate')->update(['stock' => 8, 'reorder_point' => 10]); // bajo su mínimo
        Product::where('slug', 'gorra-creative')->update(['stock' => 3, 'reorder_point' => 2]);  // 3 > 2: está bien

        $names = collect($this->getJson('/api/admin/dashboard')->assertOk()->json('alerts.low_stock'))->pluck('name')->all();

        $this->assertSame(['Pomada mate 99'], $names);
    }

    public function test_notification_log_has_a_readable_type(): void
    {
        NotificationLog::create(['type' => 'order.status_changed', 'channel' => 'system', 'status' => 'logged']);
        NotificationLog::create(['type' => 'appointment.created', 'channel' => 'system', 'status' => 'logged', 'meta' => ['template' => 'appointment.deposit_paid']]);
        NotificationLog::create(['type' => 'campaign', 'channel' => 'system', 'status' => 'logged']);

        $labels = collect($this->getJson('/api/admin/notification-logs?per_page=50')->assertOk()->json('data'))->pluck('type_label', 'type');

        $this->assertSame('Pedido cambió de estado', $labels['order.status_changed']);
        $this->assertSame('Cita confirmada con seña', $labels['appointment.created']);
        $this->assertSame('Campaña', $labels['campaign']);
        $this->assertSame('algo.nuevo', NotificationRules::label('algo.nuevo'));
    }

    public function test_report_revenue_counts_only_delivered_orders(): void
    {
        $make = fn (string $status, int $cents) => Order::create([
            'customer_name' => 'X', 'customer_phone' => '5555 0000', 'subtotal_cents' => $cents,
            'discount_cents' => 0, 'total_cents' => $cents, 'status' => $status,
        ]);
        $make(Order::STATUS_DELIVERED, 10000);
        $make(Order::STATUS_READY, 5000);
        $make(Order::STATUS_PENDING, 3000);

        $today = now()->toDateString();
        $orders = $this->getJson("/api/admin/reports/summary?date_from={$today}&date_to={$today}")->assertOk()->json('orders');

        $this->assertSame(10000, $orders['revenue_cents']);
        $this->assertSame(5000, $orders['to_collect_cents']);
    }

    public function test_order_status_subject_is_in_spanish(): void
    {
        $code = $this->postJson('/api/orders', [
            'customer_name' => 'Ana', 'customer_phone' => '5555 1234', 'customer_email' => 'ana@example.com',
            'items' => [['product_id' => Product::where('slug', 'pomada-mate')->value('id'), 'quantity' => 1]],
        ])->assertCreated()->json('order.code');
        $order = Order::where('code', $code)->firstOrFail();

        $this->patchJson("/api/admin/orders/{$order->id}/status", ['status' => 'ready'])->assertOk();

        $this->assertSame("Pedido {$code}: listo para retirar", NotificationLog::where('type', 'order.status_changed')->sole()->subject);
    }

    public function test_missing_records_answer_in_spanish(): void
    {
        $this->getJson('/api/orders/NO-EXISTE')->assertNotFound()->assertExactJson(['message' => 'No encontramos ese pedido. Revisá el código.']);
        $this->getJson('/api/admin/clients/999999')->assertNotFound()->assertJsonPath('message', 'No encontramos ese usuario.');
        $this->getJson('/api/no-existe-esta-ruta')->assertNotFound()->assertJsonPath('message', 'Esa dirección no existe.');
    }

    public function test_cash_closes_only_once_per_day_and_scope(): void
    {
        $today = now()->toDateString();
        $this->postJson('/api/admin/cash/close', ['date' => $today, 'counted_cash_cents' => 0])->assertCreated();
        $this->postJson('/api/admin/cash/close', ['date' => $today, 'counted_cash_cents' => 500])
            ->assertStatus(422)->assertJsonPath('errors.counted_cash_cents.0', 'La caja de ese día ya está cerrada.');

        // Cerrar todo el studio no impide el cierre de un barbero (es otro alcance).
        $barber = \App\Models\Barber::firstOrFail();
        $this->postJson('/api/admin/cash/close', ['date' => $today, 'barber_id' => $barber->id, 'counted_cash_cents' => 0])->assertCreated();
        $this->assertSame(2, \App\Models\CashClosing::count());
    }

    public function test_team_hears_when_a_customer_cancels_an_order(): void
    {
        $client = User::where('email', 'cliente@creativebarbershop.test')->firstOrFail();
        Sanctum::actingAs($client);
        $code = $this->postJson('/api/orders', [
            'customer_name' => $client->name, 'customer_phone' => '5555 0004',
            'items' => [['product_id' => Product::where('slug', 'gorra-creative')->value('id'), 'quantity' => 2]],
        ])->assertCreated()->json('order.code');

        $this->deleteJson("/api/account/orders/{$code}")->assertOk();

        $alert = NotificationLog::where('type', 'staff.order_cancelled')->sole();
        $this->assertSame(User::where('email', 'admin@creativebarbershop.test')->value('id'), $alert->user_id);
        $this->assertStringContainsString($code, $alert->body);
        $this->assertStringContainsString('2 × Gorra Creative', $alert->body);

        // Si lo cancela el equipo, no se avisa (por defecto).
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
        $order = $this->postJson('/api/orders', [
            'customer_name' => 'Otro', 'customer_phone' => '5555 0005',
            'items' => [['product_id' => Product::where('slug', 'gorra-creative')->value('id'), 'quantity' => 1]],
        ])->assertCreated()->json('order.code');
        $id = Order::where('code', $order)->value('id');
        $this->patchJson("/api/admin/orders/{$id}/status", ['status' => 'cancelled'])->assertOk();
        $this->assertSame(1, NotificationLog::where('type', 'staff.order_cancelled')->count());
    }

    public function test_existing_products_get_a_reorder_point(): void
    {
        Product::query()->update(['reorder_point' => 0]);
        Product::where('slug', 'pomada-mate')->update(['reorder_point' => 8]);

        (require database_path('migrations/2026_12_10_000001_set_default_reorder_point_on_products.php'))->up();

        $this->assertSame(8, Product::where('slug', 'pomada-mate')->value('reorder_point'));
        $this->assertSame(0, Product::where('reorder_point', 0)->count());
    }
}

