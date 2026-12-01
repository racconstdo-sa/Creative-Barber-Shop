<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\NotificationLog;
use App\Models\Service;
use App\Models\Setting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DepositTest extends TestCase
{
    use RefreshDatabase;

    private const SECRET = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Carbon::setTestNow(Carbon::parse('2026-11-19 09:00:00', config('app.timezone')));
        Barber::query()->update(['work_days' => json_encode([0, 1, 2, 3, 4, 5, 6]), 'commission_percent' => 50]);
        config([
            'services.recurrente.secret_key' => 'sk_test_x',
            'services.recurrente.webhook_secret' => self::SECRET,
            'services.recurrente.hold_minutes' => 30,
        ]);
        $site = Setting::site();
        $site['deposit'] = ['enabled' => true, 'amount_cents' => 5000];
        Setting::saveSite($site);
        Http::fake([
            'app.recurrente.com/api/checkouts' => Http::response(['id' => 'ch_123', 'checkout_url' => 'https://pay.test/ch_123'], 201),
        ]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function book(?string $date = null)
    {
        return $this->postJson('/api/appointments', [
            'service_id' => Service::where('slug', 'corte-clasico')->value('id'),
            'barber_id' => Barber::where('slug', 'diego-marroquin')->value('id'),
            'date' => $date ?? Carbon::tomorrow()->toDateString(),
            'start_time' => '10:00',
            'customer_name' => 'Ana',
            'customer_phone' => '5555 1234',
        ]);
    }

    private function signedWebhook(array $body)
    {
        $payload = json_encode($body);
        $id = 'msg_1';
        $ts = (string) time();
        $sig = base64_encode(hash_hmac('sha256', "{$id}.{$ts}.{$payload}", base64_decode(substr(self::SECRET, 6)), true));

        return $this->call('POST', '/api/webhooks/recurrente', [], [], [], [
            'HTTP_SVIX_ID' => $id, 'HTTP_SVIX_TIMESTAMP' => $ts, 'HTTP_SVIX_SIGNATURE' => "v1,{$sig}", 'CONTENT_TYPE' => 'application/json',
        ], $payload);
    }

    public function test_booking_holds_the_slot_and_webhook_confirms(): void
    {
        $res = $this->book()->assertCreated()
            ->assertJsonPath('deposit.checkout_url', 'https://pay.test/ch_123')
            ->assertJsonPath('appointment.status', 'pending');

        Http::assertSent(fn (Request $r) => $r->url() === 'https://app.recurrente.com/api/checkouts'
            && $r->hasHeader('X-SECRET-KEY', 'sk_test_x')
            && $r['items'][0]['amount_in_cents'] === 5000
            && $r['items'][0]['currency'] === 'GTQ'
            && str_contains($r['success_url'], '/turno/'.$res->json('manage_token')));

        // El lugar está tomado mientras se paga.
        $this->book()->assertStatus(422);
        // Todavía no se avisa al cliente ni al barbero.
        $this->assertSame(0, NotificationLog::whereIn('type', ['appointment.created', 'barber.appointment_created'])->where('related_id', Appointment::where('code', $res->json('appointment.code'))->value('id'))->count());

        // Firma inválida → 401.
        $this->postJson('/api/webhooks/recurrente', ['event_type' => 'intent.succeeded', 'checkout' => ['id' => 'ch_123']])->assertStatus(401);

        $this->signedWebhook(['event_type' => 'intent.succeeded', 'checkout' => ['id' => 'ch_123', 'status' => 'paid']])->assertOk();
        $this->signedWebhook(['event_type' => 'intent.succeeded', 'checkout' => ['id' => 'ch_123']])->assertOk(); // duplicado

        $appointment = Appointment::where('code', $res->json('appointment.code'))->firstOrFail();
        $this->assertSame('paid', $appointment->deposit_status);
        $this->assertSame(Appointment::STATUS_CONFIRMED, $appointment->status);
        $this->assertSame(1, NotificationLog::where('type', 'appointment.created')->where('related_id', $appointment->id)->count());
        $this->assertSame(1, NotificationLog::where('type', 'barber.appointment_created')->where('related_id', $appointment->id)->count());
    }

    public function test_unpaid_hold_expires_and_frees_the_slot(): void
    {
        $code = $this->book()->assertCreated()->json('appointment.code');

        Carbon::setTestNow(now()->addMinutes(31));
        $this->artisan('app:expire-deposits')->assertSuccessful();

        $appointment = Appointment::where('code', $code)->firstOrFail();
        $this->assertSame(Appointment::STATUS_CANCELLED, $appointment->status);
        $this->assertSame('expired', $appointment->deposit_status);
        $this->book()->assertCreated();
    }

    public function test_return_from_checkout_confirms_by_asking_recurrente(): void
    {
        $token = $this->book()->assertCreated()->json('manage_token');
        Http::fake(['app.recurrente.com/api/checkouts/*' => Http::response(['id' => 'ch_123', 'status' => 'paid'], 200)]);

        $this->getJson("/api/appointments/manage/{$token}")
            ->assertOk()
            ->assertJsonPath('appointment.status', 'confirmed')
            ->assertJsonPath('appointment.deposit_status', 'paid')
            ->assertJsonPath('deposit_checkout_url', null);
    }

    public function test_paid_deposit_reduces_what_is_charged_and_counts_for_commission(): void
    {
        $code = $this->book(Carbon::today()->toDateString())->assertCreated()->json('appointment.code');
        $appointment = Appointment::where('code', $code)->firstOrFail();
        app(\App\Services\DepositService::class)->markPaid($appointment);

        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
        $this->patchJson("/api/admin/appointments/{$appointment->id}", ['status' => 'completed'])->assertOk();
        $this->putJson("/api/admin/appointments/{$appointment->id}/payment", ['payment_method' => 'cash'])->assertOk();

        $price = Service::where('slug', 'corte-clasico')->value('price_cents');
        $this->assertSame($price - 5000, $appointment->fresh()->paid_cents);

        $this->getJson('/api/admin/cash?date='.Carbon::today()->toDateString())
            ->assertJsonPath('methods.cash.services_cents', $price - 5000)
            ->assertJsonPath('totals.online_deposits_cents', 5000)
            ->assertJsonPath('barbers.0.commission_cents', intdiv($price * 50, 100));
    }

    public function test_staff_bookings_and_disabled_setting_skip_the_deposit(): void
    {
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
        $this->book()->assertCreated()->assertJsonMissingPath('deposit')->assertJsonPath('appointment.status', 'confirmed');

        $site = Setting::site();
        $site['deposit']['enabled'] = false;
        Setting::saveSite($site);
        $this->assertSame(0, app(\App\Services\DepositService::class)->requiredCents());
    }
}
