<?php

namespace Tests\Feature;

use App\Models\Barber;
use App\Models\Coupon;
use App\Models\Redemption;
use App\Models\Reward;
use App\Models\Service;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BugFixesTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Carbon::setTestNow(Carbon::parse('2026-11-19 09:00:00', config('app.timezone')));
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    // Bug 1: el carrito valida cupones contra POST /api/coupons/validate.

    public function test_cart_can_validate_a_coupon(): void
    {
        Coupon::create([
            'code' => 'BIENVENIDA',
            'name' => 'Bienvenida 10%',
            'type' => 'percent',
            'value' => 10,
            'min_total_cents' => 0,
            'is_active' => true,
        ]);

        $this->postJson('/api/coupons/validate', ['code' => 'bienvenida', 'subtotal_cents' => 20000])
            ->assertOk()
            ->assertJsonPath('valid', true)
            ->assertJsonPath('discount_cents', 2000)
            ->assertJsonPath('total_cents', 18000);
    }

    public function test_invalid_coupon_returns_validation_message(): void
    {
        Coupon::create([
            'code' => 'MINIMO',
            'name' => 'Con mínimo',
            'type' => 'fixed',
            'value' => 5000,
            'min_total_cents' => 50000,
            'is_active' => true,
        ]);

        $this->postJson('/api/coupons/validate', ['code' => 'NOEXISTE', 'subtotal_cents' => 1000])
            ->assertStatus(422)
            ->assertJsonPath('valid', false);

        $this->postJson('/api/coupons/validate', ['code' => 'MINIMO', 'subtotal_cents' => 1000])
            ->assertStatus(422)
            ->assertJsonPath('message', 'El pedido no alcanza el mínimo para este cupón.');
    }

    // Bug 2: las notificaciones al cliente usan un canal real (email/whatsapp).

    public function test_booking_notification_goes_by_email_when_customer_left_one(): void
    {
        config(['mail.default' => 'smtp', 'mail.from.address' => 'hola@creativebarbershop.test']);
        Mail::fake();

        $code = $this->bookTomorrow(['customer_email' => 'ana@example.com'])->json('appointment.code');

        $this->assertDatabaseHas('notification_logs', [
            'type' => 'appointment.created',
            'channel' => 'email',
            'recipient' => 'ana@example.com',
            'status' => 'sent',
        ]);
        $this->assertNotNull($code);
    }

    public function test_booking_notification_goes_by_whatsapp_without_email(): void
    {
        config(['services.whatsapp.webhook_url' => 'https://wa.example.test/hook', 'services.whatsapp.token' => 'tkn']);
        Http::fake(['wa.example.test/*' => Http::response(['ok' => true], 200)]);

        $this->bookTomorrow(['customer_phone' => '5555 1234']);

        $this->assertDatabaseHas('notification_logs', [
            'type' => 'appointment.created',
            'channel' => 'whatsapp',
            'recipient' => '5555 1234',
            'status' => 'sent',
        ]);
        Http::assertSent(fn (HttpRequest $request) => $request->url() === 'https://wa.example.test/hook'
            && $request['to'] === '50255551234'
            && $request->hasHeader('Authorization', 'Bearer tkn'));
    }

    // Bug 3: un canje vencido queda marcado como "expired".

    public function test_validating_an_expired_redemption_persists_expired_status(): void
    {
        $redemption = $this->pendingRedemption(Carbon::now()->subDay());
        Sanctum::actingAs(User::where('email', 'diego@creativebarbershop.test')->firstOrFail());

        $this->postJson('/api/barber/redeem', ['code' => $redemption->code])
            ->assertStatus(422)
            ->assertJsonPath('errors.code.0', 'Ese canje ya venció.');

        $this->assertSame('expired', $redemption->fresh()->status);

        // Segundo intento: ya no está pendiente.
        $this->postJson('/api/barber/redeem', ['code' => $redemption->code])
            ->assertStatus(422)
            ->assertJsonPath('errors.code.0', 'Ese canje ya fue usado o venció.');
    }

    public function test_expire_redemptions_command_only_touches_overdue_pending(): void
    {
        $overdue = $this->pendingRedemption(Carbon::now()->subHour());
        $current = $this->pendingRedemption(Carbon::now()->addDays(5));
        $used = $this->pendingRedemption(Carbon::now()->subDay());
        $used->update(['status' => 'used', 'used_at' => Carbon::now()->subDays(2)]);

        $this->artisan('app:expire-redemptions')->assertSuccessful();

        $this->assertSame('expired', $overdue->fresh()->status);
        $this->assertSame('pending', $current->fresh()->status);
        $this->assertSame('used', $used->fresh()->status);
    }

    // Bug 4: el panel /barber se controla con el permiso barber.panel.

    public function test_receptionist_can_use_barber_panel(): void
    {
        $receptionist = User::create([
            'name' => 'Recepción',
            'email' => 'recepcion@creativebarbershop.test',
            'password' => 'secret-pass',
            'role' => User::ROLE_RECEPTIONIST,
        ]);
        Sanctum::actingAs($receptionist);

        $this->getJson('/api/barber/agenda')->assertOk();

        $redemption = $this->pendingRedemption(Carbon::now()->addDays(5));
        $this->postJson('/api/barber/redeem', ['code' => $redemption->code])->assertOk();
    }

    public function test_barber_panel_respects_permission_overrides(): void
    {
        $client = User::where('email', 'cliente@creativebarbershop.test')->firstOrFail();
        Sanctum::actingAs($client);
        $this->getJson('/api/barber/agenda')->assertForbidden();

        $barber = User::where('email', 'diego@creativebarbershop.test')->firstOrFail();
        $barber->permissionOverrides()->create(['permission' => 'barber.panel', 'allowed' => false]);
        Sanctum::actingAs($barber->fresh());
        $this->getJson('/api/barber/agenda')->assertForbidden();

        $other = User::where('email', 'sofia@creativebarbershop.test')->firstOrFail();
        Sanctum::actingAs($other);
        $this->getJson('/api/barber/agenda')->assertOk();
    }

    private function bookTomorrow(array $overrides = [])
    {
        $service = Service::where('slug', 'corte-clasico')->firstOrFail();
        $barber = Barber::where('slug', 'diego-marroquin')->firstOrFail();
        $barber->update(['work_days' => [0, 1, 2, 3, 4, 5, 6]]);

        return $this->postJson('/api/appointments', array_merge([
            'service_id' => $service->id,
            'barber_id' => $barber->id,
            'date' => Carbon::tomorrow()->toDateString(),
            'start_time' => '10:00',
            'customer_name' => 'Ana Pérez',
            'customer_phone' => '5555 1234',
        ], $overrides))->assertCreated();
    }

    private function pendingRedemption(Carbon $expiresAt): Redemption
    {
        return Redemption::create([
            'user_id' => User::where('email', 'cliente@creativebarbershop.test')->value('id'),
            'reward_id' => Reward::where('slug', 'corte-clasico-gratis')->value('id'),
            'points_spent' => 100,
            'status' => 'pending',
            'expires_at' => $expiresAt,
        ]);
    }
}
