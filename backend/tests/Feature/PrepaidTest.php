<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\CustomerPackage;
use App\Models\GiftCard;
use App\Models\Service;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PrepaidTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $client;
    private Service $corte;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Carbon::setTestNow(Carbon::parse('2026-11-19 09:00:00', config('app.timezone')));
        Barber::query()->update(['work_days' => json_encode([0, 1, 2, 3, 4, 5, 6]), 'commission_percent' => 50]);
        $this->admin = User::where('email', 'admin@creativebarbershop.test')->firstOrFail();
        $this->client = User::where('email', 'cliente@creativebarbershop.test')->firstOrFail();
        $this->corte = Service::where('slug', 'corte-clasico')->firstOrFail();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    /** Turno de hoy del cliente, completado y sin cobrar. */
    private function completedAppointment(string $time, ?User $owner = null): Appointment
    {
        Sanctum::actingAs($owner ?? $this->client);
        $code = $this->postJson('/api/appointments', [
            'service_id' => $this->corte->id,
            'barber_id' => Barber::where('slug', 'diego-marroquin')->value('id'),
            'date' => Carbon::today()->toDateString(),
            'start_time' => $time,
            'customer_name' => 'Cliente Demo',
            'customer_phone' => '5555 1234',
        ])->assertCreated()->json('appointment.code');

        $appointment = Appointment::where('code', $code)->firstOrFail();
        Sanctum::actingAs($this->admin);
        $this->patchJson("/api/admin/appointments/{$appointment->id}", ['status' => 'completed'])->assertOk();

        return $appointment;
    }

    public function test_sell_and_use_a_package(): void
    {
        Sanctum::actingAs($this->admin);
        $packageId = $this->postJson('/api/admin/packages', [
            'name' => '4 cortes', 'service_id' => $this->corte->id, 'sessions' => 4, 'price_cents' => 48000, 'validity_days' => 60,
        ])->assertCreated()->json('data.id');

        $this->postJson('/api/admin/customer-packages', ['package_id' => $packageId, 'client_email' => 'nadie@example.com', 'payment_method' => 'cash'])
            ->assertStatus(422);
        $this->postJson('/api/admin/customer-packages', ['package_id' => $packageId, 'client_email' => $this->client->email, 'payment_method' => 'card'])
            ->assertCreated()
            ->assertJsonPath('data.remaining', 4);

        $appointment = $this->completedAppointment('11:00');
        $this->putJson("/api/admin/appointments/{$appointment->id}/payment", ['payment_method' => 'package', 'tip_cents' => 1000])->assertOk();

        $appointment->refresh();
        $this->assertSame('package', $appointment->payment_method);
        $this->assertSame(12000, $appointment->paid_cents, 'Valor de la sesión = 48000 / 4.');
        $this->assertSame(3, CustomerPackage::sole()->remaining());

        // No se cobra dos veces con prepago.
        $this->putJson("/api/admin/appointments/{$appointment->id}/payment", ['payment_method' => 'cash'])->assertStatus(422);

        $cash = $this->getJson('/api/admin/cash?date='.Carbon::today()->toDateString())->assertOk();
        $cash->assertJsonPath('methods.card.prepaid_sales_cents', 48000)  // la venta del paquete
            ->assertJsonPath('methods.cash.tips_cents', 1000)                // propina del turno con prepago
            ->assertJsonPath('totals.prepaid_used_cents', 12000)
            ->assertJsonPath('totals.services_cents', 0)                     // el turno no vuelve a sumar a caja
            ->assertJsonPath('barbers.0.commission_cents', 6000);            // 50% del valor de la sesión

        Sanctum::actingAs($this->client);
        $this->getJson('/api/account')->assertOk()->assertJsonPath('packages.0.remaining', 3);
    }

    public function test_package_for_another_service_or_expired_is_rejected(): void
    {
        $other = Service::where('slug', '!=', 'corte-clasico')->firstOrFail();
        CustomerPackage::create([
            'user_id' => $this->client->id, 'name' => 'Barba x3', 'service_id' => $other->id, 'sessions_total' => 3,
            'price_paid_cents' => 9000, 'payment_method' => 'cash', 'expires_at' => now()->addDays(10),
        ]);
        CustomerPackage::create([
            'user_id' => $this->client->id, 'name' => 'Vencido', 'service_id' => null, 'sessions_total' => 3,
            'price_paid_cents' => 9000, 'payment_method' => 'cash', 'expires_at' => now()->subDay(),
        ]);

        $appointment = $this->completedAppointment('11:00');
        $this->putJson("/api/admin/appointments/{$appointment->id}/payment", ['payment_method' => 'package'])->assertStatus(422);
    }

    public function test_gift_card_balance_and_redemption(): void
    {
        Sanctum::actingAs($this->admin);
        $code = $this->postJson('/api/admin/gift-cards', ['amount_cents' => 20000, 'recipient_name' => 'Luis', 'payment_method' => 'cash'])
            ->assertCreated()->json('data.code');
        $this->assertMatchesRegularExpression('/^CB-G-[A-Z0-9]{6}$/', $code);

        $this->getJson("/api/gift-cards/{$code}")->assertOk()->assertJsonPath('gift_card.balance_cents', 20000)->assertJsonMissingPath('gift_card.purchaser_name');

        $first = $this->completedAppointment('11:00');
        $this->putJson("/api/admin/appointments/{$first->id}/payment", ['payment_method' => 'gift_card', 'gift_code' => strtolower($code)])->assertOk();
        $this->assertSame(20000 - $this->corte->price_cents, GiftCard::sole()->balance_cents);

        $second = $this->completedAppointment('12:00');
        $this->putJson("/api/admin/appointments/{$second->id}/payment", ['payment_method' => 'gift_card', 'gift_code' => $code])
            ->assertStatus(422)
            ->assertJsonValidationErrors('gift_code');
    }
}
