<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\LoyaltyTransaction;
use App\Models\NotificationLog;
use App\Models\Service;
use App\Models\Setting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class InsightsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Carbon::setTestNow(Carbon::parse('2026-11-19 09:00:00', config('app.timezone')));
        // Arrancamos sin el historial de demo para controlar los números.
        Appointment::query()->delete();
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function visit(?User $user, string $phone, string $date, string $status = Appointment::STATUS_COMPLETED, string $time = '10:00:00'): void
    {
        Appointment::create([
            'user_id' => $user?->id,
            'service_id' => Service::where('slug', 'corte-clasico')->value('id'),
            'barber_id' => Barber::where('slug', 'diego-marroquin')->value('id'),
            'customer_name' => $user?->name ?? 'Invitado', 'customer_phone' => $phone,
            'date' => $date, 'start_time' => $time, 'end_time' => '10:45:00',
            'price_cents' => 15000, 'status' => $status,
        ]);
    }

    private function client(string $email, array $extra = []): User
    {
        return User::create(['name' => 'Cliente '.$email, 'email' => $email, 'password' => 'una-clave-larga', 'role' => User::ROLE_CLIENT] + $extra);
    }

    public function test_new_returning_at_risk_and_heatmap(): void
    {
        $regular = $this->client('regular@example.com');
        // Viene cada ~14 días; última visita hace 5 días.
        foreach (['2026-10-01', '2026-10-15', '2026-10-29', '2026-11-14'] as $d) {
            $this->visit($regular, '5555 0001', $d);
        }
        $lost = $this->client('perdido@example.com');
        // Venía cada 10 días; la última fue hace 50.
        foreach (['2026-09-10', '2026-09-20', '2026-09-30'] as $d) {
            $this->visit($lost, '5555 0002', $d);
        }
        // Invitado nuevo (por teléfono) en el período.
        $this->visit(null, '+502 5555-0003', '2026-11-10');

        $report = $this->getJson('/api/admin/reports/clients?from=2026-10-21&to=2026-11-19')->assertOk()->json();

        $this->assertSame(2, $report['clients_in_period']);
        $this->assertSame(1, $report['new_clients']);
        $this->assertSame(1, $report['returning_clients']);
        $this->assertSame(1, $report['at_risk_total']);
        $this->assertSame('Cliente perdido@example.com', $report['at_risk'][0]['name']);
        $this->assertSame(10, $report['at_risk'][0]['usual_every_days']);
        $this->assertSame(1, $report['heatmap'][4][10], 'Un turno un jueves (29/10) a las 10 dentro del período.');
        $this->assertSame(1, $report['heatmap'][6][10], 'Y uno un sábado (14/11).');
    }

    public function test_campaign_to_inactive_clients_respects_opt_out(): void
    {
        $inactive = $this->client('inactivo@example.com', ['phone' => '5555 1111']);
        $this->visit($inactive, '5555 1111', '2026-08-01');
        $optedOut = $this->client('baja@example.com', ['marketing_opt_out' => true]);
        $this->visit($optedOut, '5555 2222', '2026-08-01');
        $recent = $this->client('reciente@example.com');
        $this->visit($recent, '5555 3333', '2026-11-10');

        $this->postJson('/api/admin/campaigns/preview', ['segment' => ['type' => 'inactive', 'days' => 60]])
            ->assertOk()->assertJsonPath('count', 1)->assertJsonPath('sample.0.email', 'inactivo@example.com');

        $this->postJson('/api/admin/campaigns', [
            'name' => 'Te extrañamos', 'segment' => ['type' => 'inactive', 'days' => 60],
            'message' => 'Hola {{first_name}}, hace rato no venís. Esta semana el corte va con 10% de descuento.',
        ])->assertCreated()->assertJsonPath('data.recipients', 1);

        $log = NotificationLog::where('type', 'campaign')->sole();
        $this->assertSame($inactive->id, $log->user_id);
        $this->assertStringStartsWith('Hola Cliente,', $log->body);
        $this->assertStringContainsString('desactivalos en Mi cuenta', $log->body);

        // El formato nuevo, igual al de los mensajes: {nombre}, {cliente}, {negocio}.
        $this->postJson('/api/admin/campaigns', [
            'name' => 'Formato nuevo', 'segment' => ['type' => 'inactive', 'days' => 60],
            'message' => 'Hola {nombre}, te esperamos en {negocio} esta semana.',
        ])->assertCreated();
        $body = NotificationLog::where('type', 'campaign')->latest('id')->first()->body;
        $this->assertStringStartsWith('Hola Cliente, te esperamos en ', $body);
        $this->assertStringNotContainsString('{', $body);
    }

    public function test_campaigns_need_permission(): void
    {
        Sanctum::actingAs(User::create(['name' => 'R', 'email' => 'r@example.com', 'password' => 'una-clave-larga', 'role' => User::ROLE_RECEPTIONIST]));
        $this->postJson('/api/admin/campaigns/preview', ['segment' => ['type' => 'all']])->assertForbidden();
    }

    public function test_birthday_greeting_once_a_year_with_points(): void
    {
        $site = Setting::site();
        $site['customer_rules'] = ['birthday_points' => 50] + ($site['customer_rules'] ?? []);
        Setting::saveSite($site);
        $cumple = $this->client('cumple@example.com', ['birthday' => '1990-11-19']);
        $this->client('otro@example.com', ['birthday' => '1990-11-20']);

        $this->artisan('app:send-birthday-greetings')->assertSuccessful();
        $this->artisan('app:send-birthday-greetings')->assertSuccessful();

        $this->assertSame(1, NotificationLog::where('type', 'birthday')->count());
        $this->assertSame(50, (int) LoyaltyTransaction::where('user_id', $cumple->id)->sum('points'));

        Sanctum::actingAs($cumple);
        $this->patchJson('/api/account/preferences', ['birthday' => '2030-01-01'])->assertStatus(422);
        $this->patchJson('/api/account/preferences', ['marketing_opt_out' => true])->assertOk()->assertJsonPath('user.marketing_opt_out', true);
    }
}
