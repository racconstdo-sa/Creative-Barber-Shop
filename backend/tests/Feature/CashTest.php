<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\Order;
use App\Models\Product;
use App\Models\Service;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CashTest extends TestCase
{
    use RefreshDatabase;

    private Barber $diego;
    private Service $corte;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Carbon::setTestNow(Carbon::parse('2026-11-19 09:00:00', config('app.timezone')));
        $this->diego = Barber::where('slug', 'diego-marroquin')->firstOrFail();
        $this->diego->update(['work_days' => [0, 1, 2, 3, 4, 5, 6], 'commission_percent' => 40]);
        $this->corte = Service::where('slug', 'corte-clasico')->firstOrFail();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function bookToday(string $time): Appointment
    {
        $code = $this->bookAppointment([
            'service_id' => $this->corte->id,
            'barber_id' => $this->diego->id,
            'date' => Carbon::today()->toDateString(),
            'start_time' => $time,
            'customer_name' => 'Ana',
            'customer_phone' => '5555 1234',
        ])->assertCreated()->json('appointment.code');

        return Appointment::where('code', $code)->firstOrFail();
    }

    public function test_checkin_records_payment_tip_and_frozen_commission(): void
    {
        $appointment = $this->bookToday('11:00');
        Sanctum::actingAs(User::where('email', 'diego@creativebarbershop.test')->firstOrFail());

        $this->postJson('/api/barber/checkin', [
            'code' => $appointment->code,
            'payment_method' => 'card',
            'payment_reference' => 'AUT-778899',
            'tip_cents' => 2000,
        ])->assertOk()
            ->assertJsonPath('appointment.payment_method', 'card')
            ->assertJsonPath('appointment.payment_reference', 'AUT-778899');

        $appointment->refresh();
        $this->assertSame($this->corte->price_cents, $appointment->paid_cents);
        $this->assertSame(2000, $appointment->tip_cents);
        $this->assertSame(40, $appointment->commission_percent);

        // Cambiar el % después no altera lo ya cobrado.
        $this->diego->update(['commission_percent' => 10]);

        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
        $commission = intdiv($this->corte->price_cents * 40, 100);
        $this->getJson('/api/admin/reports/commissions?from=2026-11-01&to=2026-11-30')
            ->assertOk()
            ->assertJsonPath('barbers.0.commission_cents', $commission)
            ->assertJsonPath('barbers.0.tips_cents', 2000)
            ->assertJsonPath('barbers.0.to_pay_cents', $commission + 2000)
            ->assertJsonPath('barbers.0.current_percent', 10);
    }

    public function test_day_summary_close_and_unpaid_list(): void
    {
        $paidCash = $this->bookToday('11:00');
        $unpaid = $this->bookToday('12:00');

        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
        foreach ([$paidCash, $unpaid] as $a) {
            $this->patchJson("/api/admin/appointments/{$a->id}", ['status' => 'completed'])->assertOk();
        }

        $this->putJson("/api/admin/appointments/{$paidCash->id}/payment", [
            'payment_method' => 'cash', 'paid_cents' => 12000, 'tip_cents' => 1000,
        ])->assertOk();

        // Pedido de tienda entregado y pagado con transferencia.
        $product = Product::where('slug', 'pomada-mate')->firstOrFail();
        $orderCode = $this->postJson('/api/orders', [
            'customer_name' => 'Luis', 'customer_phone' => '4444 0000',
            'items' => [['product_id' => $product->id, 'quantity' => 1]],
        ])->assertCreated()->json('order.code');
        $order = Order::where('code', $orderCode)->firstOrFail();
        $this->patchJson("/api/admin/orders/{$order->id}/status", ['status' => 'ready'])->assertOk();
        $this->patchJson("/api/admin/orders/{$order->id}/status", ['status' => 'delivered', 'payment_method' => 'transfer', 'payment_reference' => 'TRF-1'])->assertOk();

        $this->getJson('/api/admin/cash?date='.Carbon::today()->toDateString())
            ->assertOk()
            ->assertJsonPath('methods.cash.total_cents', 13000)
            ->assertJsonPath('methods.transfer.shop_cents', $order->total_cents)
            ->assertJsonPath('totals.expected_cash_cents', 13000)
            ->assertJsonPath('totals.unpaid_appointments', 1)
            ->assertJsonPath('unpaid.0.code', $unpaid->code)
            ->assertJsonPath('barbers.0.commission_cents', 4800)
            ->assertJsonPath('barbers.0.to_pay_cents', 5800);

        $this->postJson('/api/admin/cash/close', [
            'date' => Carbon::today()->toDateString(),
            'counted_cash_cents' => 12500,
        ])->assertCreated()->assertJsonPath('closing.difference_cents', -500);

        $this->getJson('/api/admin/cash?date='.Carbon::today()->toDateString())
            ->assertJsonCount(1, 'closings');
    }

    public function test_only_completed_appointments_can_be_paid(): void
    {
        $appointment = $this->bookToday('11:00');
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());

        $this->putJson("/api/admin/appointments/{$appointment->id}/payment", ['payment_method' => 'cash'])
            ->assertStatus(422);
    }

    public function test_cash_requires_permission_and_public_lookup_hides_payment(): void
    {
        $appointment = $this->bookToday('11:00');
        Sanctum::actingAs(User::where('email', 'diego@creativebarbershop.test')->firstOrFail());
        $this->getJson('/api/admin/cash')->assertForbidden();

        Sanctum::actingAs(User::create([
            'name' => 'Recepción', 'email' => 'recep@example.com', 'password' => 'una-clave-larga', 'role' => User::ROLE_RECEPTIONIST,
        ]));
        $this->getJson('/api/admin/cash')->assertOk();

        $this->getJson("/api/appointments/{$appointment->code}")
            ->assertOk()
            ->assertJsonMissingPath('appointment.tip_cents')
            ->assertJsonMissingPath('appointment.payment_method');
    }
}
