<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\NotificationLog;
use App\Models\Reward;
use App\Models\Service;
use App\Models\Setting;
use App\Models\User;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\URL;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CustomerFeaturesTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Carbon::setTestNow(Carbon::parse('2026-11-19 09:00:00', config('app.timezone')));
        config(['app.frontend_url' => 'https://creativebarbershop.test']);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    // Verificación de correo

    public function test_register_sends_verification_and_link_verifies(): void
    {
        Notification::fake();

        $this->postJson('/api/auth/register', [
            'name' => 'Ana Pérez',
            'email' => 'ana@example.com',
            'password' => 'ClaveSegura1',
            'password_confirmation' => 'ClaveSegura1',
        ])->assertCreated()->assertJsonPath('user.email_verified', false);

        $user = User::where('email', 'ana@example.com')->firstOrFail();
        $url = null;
        Notification::assertSentTo($user, VerifyEmail::class, function (VerifyEmail $notification) use ($user, &$url) {
            $url = $notification->toMail($user)->actionUrl;

            return true;
        });

        $this->get($url)->assertRedirect('https://creativebarbershop.test/cuenta?verificado=1');
        $this->assertTrue($user->fresh()->hasVerifiedEmail());
    }

    public function test_verification_link_rejects_tampered_or_expired_urls(): void
    {
        $user = User::create([
            'name' => 'Sin Verificar',
            'email' => 'sinverificar@example.com',
            'password' => 'ClaveSegura1',
            'role' => User::ROLE_CLIENT,
        ]);

        $wrongHash = URL::temporarySignedRoute('verification.verify', now()->addHour(), ['id' => $user->id, 'hash' => sha1('otro@example.com')]);
        $this->get($wrongHash)->assertRedirect('https://creativebarbershop.test/cuenta?verificado=invalido');

        $expired = URL::temporarySignedRoute('verification.verify', now()->subMinute(), ['id' => $user->id, 'hash' => sha1($user->email)]);
        $this->get($expired)->assertRedirect('https://creativebarbershop.test/cuenta?verificado=vencido');

        $this->assertFalse($user->fresh()->hasVerifiedEmail());
    }

    public function test_unverified_client_cannot_redeem_and_can_resend(): void
    {
        Notification::fake();
        $user = User::create([
            'name' => 'Sin Verificar',
            'email' => 'sinverificar@example.com',
            'password' => 'ClaveSegura1',
            'role' => User::ROLE_CLIENT,
        ]);
        $user->loyaltyTransactions()->create(['points' => 5000, 'reason' => 'Ajuste de prueba']);
        $reward = Reward::where('slug', 'corte-clasico-gratis')->firstOrFail();

        Sanctum::actingAs($user);

        $this->postJson('/api/account/redeem', ['reward_id' => $reward->id])
            ->assertForbidden()
            ->assertJsonPath('code', 'email_unverified');

        $this->postJson('/api/auth/email/resend')->assertOk();
        Notification::assertSentTo($user, VerifyEmail::class);

        $user->markEmailAsVerified();
        $this->postJson('/api/account/redeem', ['reward_id' => $reward->id])->assertCreated();
    }

    public function test_google_accounts_are_verified(): void
    {
        config(['services.google.client_id' => 'cn-client-id']);
        Http::fake(['oauth2.googleapis.com/*' => Http::response([
            'aud' => 'cn-client-id', 'sub' => 'g-1', 'email' => 'g@example.com', 'email_verified' => 'true', 'name' => 'G',
        ])]);

        $this->postJson('/api/auth/google', ['credential' => 'x'])
            ->assertOk()
            ->assertJsonPath('user.email_verified', true);
    }

    // Faltas (no-shows)

    public function test_repeated_no_shows_block_online_booking_matching_phone_formats(): void
    {
        $this->noShow('+502 5555-1234', Carbon::today()->subDays(10));
        $this->noShow('55551234', Carbon::today()->subDays(40));
        $this->noShow('5555 1234', Carbon::today()->subDays(90));

        $this->book('(502) 5555 1234')
            ->assertStatus(422)
            ->assertJsonValidationErrors('customer_phone');

        // Otro teléfono no se ve afectado.
        $this->book('4444 0000')->assertCreated();
    }

    public function test_old_no_shows_outside_window_do_not_count(): void
    {
        $this->noShow('5555 1234', Carbon::today()->subDays(10));
        $this->noShow('5555 1234', Carbon::today()->subDays(20));
        $this->noShow('5555 1234', Carbon::today()->subDays(400));

        $this->book('5555 1234')->assertCreated();
    }

    public function test_staff_can_still_book_and_limit_zero_disables_the_rule(): void
    {
        foreach ([5, 15, 25] as $daysAgo) {
            $this->noShow('5555 1234', Carbon::today()->subDays($daysAgo));
        }

        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
        $this->book('5555 1234', '10:00')->assertCreated();

        $this->putJson('/api/admin/settings', $this->siteWith(['customer_rules' => ['no_show_limit' => 0]]))->assertOk();
        $this->assertSame(0, Setting::customerRules()['no_show_limit']);
        $this->assertSame(180, Setting::customerRules()['no_show_window_days']);

        $this->app['auth']->forgetGuards();
        $this->book('5555 1234', '11:00')->assertCreated();
    }

    public function test_admin_sees_no_show_counts(): void
    {
        $client = User::where('email', 'cliente@creativebarbershop.test')->firstOrFail();
        $this->noShow($client->phone, Carbon::today()->subDays(3), $client->id);

        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());

        $this->getJson("/api/admin/clients/{$client->id}")
            ->assertOk()
            ->assertJsonPath('stats.no_shows', 1)
            ->assertJsonPath('stats.no_show_blocked', false);

        $this->getJson('/api/admin/appointments?status=no_show')
            ->assertOk()
            ->assertJsonPath('data.0.customer_no_shows', 1);
    }

    // "Ya te toca"

    public function test_comeback_reminder_is_sent_once_with_booking_link(): void
    {
        $client = $this->client('ana@example.com');
        $last = $this->completed($client, Carbon::today()->subDays(28));

        $this->artisan('app:send-comeback-reminders')->assertSuccessful();
        $this->artisan('app:send-comeback-reminders')->assertSuccessful();

        $logs = NotificationLog::where('type', 'appointment.comeback')->get();
        $this->assertCount(1, $logs);
        $this->assertSame($last->id, $logs[0]->related_id);
        $this->assertSame('email', $logs[0]->channel);
        $this->assertStringContainsString(
            'https://creativebarbershop.test/reservar?service=corte-clasico&barber=diego-marroquin',
            $logs[0]->body,
        );
    }

    public function test_comeback_skips_opted_out_upcoming_recent_and_too_old(): void
    {
        $optedOut = $this->client('optout@example.com', false);
        $this->completed($optedOut, Carbon::today()->subDays(30));

        $upcoming = $this->client('upcoming@example.com');
        $this->completed($upcoming, Carbon::today()->subDays(30));
        $this->appointmentFor($upcoming, Carbon::today()->addDays(2), Appointment::STATUS_CONFIRMED);

        $recent = $this->client('recent@example.com');
        $this->completed($recent, Carbon::today()->subDays(10));

        $tooOld = $this->client('old@example.com');
        $this->completed($tooOld, Carbon::today()->subDays(200));

        $this->artisan('app:send-comeback-reminders')->assertSuccessful();

        $this->assertSame(0, NotificationLog::where('type', 'appointment.comeback')->count());
    }

    public function test_client_can_turn_comeback_reminders_off(): void
    {
        $client = $this->client('ana@example.com');
        Sanctum::actingAs($client);

        $this->patchJson('/api/account/preferences', ['comeback_reminders' => false])
            ->assertOk()
            ->assertJsonPath('user.comeback_reminders', false);

        $this->completed($client->fresh(), Carbon::today()->subDays(28));
        $this->artisan('app:send-comeback-reminders')->assertSuccessful();
        $this->assertSame(0, NotificationLog::where('type', 'appointment.comeback')->count());
    }

    public function test_comeback_days_zero_turns_the_reminder_off(): void
    {
        $site = Setting::site();
        $site['customer_rules'] = ['comeback_days' => 0];
        Setting::saveSite($site);

        $this->completed($this->client('ana@example.com'), Carbon::today()->subDays(28));
        $this->artisan('app:send-comeback-reminders')->assertSuccessful();

        $this->assertSame(0, NotificationLog::where('type', 'appointment.comeback')->count());
    }

    // Helpers

    // Solo cuentan las faltas que marca el equipo; las que cierra el sistema no.

    public function test_auto_closed_appointments_do_not_count_as_no_shows(): void
    {
        foreach ([10, 40, 90] as $days) {
            $this->appointmentFor(null, Carbon::today()->subDays($days), Appointment::STATUS_CONFIRMED, '5555 1234');
        }

        $this->artisan('app:close-stale-appointments')->assertSuccessful();

        $this->assertSame(3, Appointment::where('status', Appointment::STATUS_NO_SHOW)->where('auto_closed', true)->count());
        $this->book('5555 1234')->assertCreated();
    }

    public function test_staff_confirming_an_auto_closed_no_show_makes_it_count(): void
    {
        $appointments = collect([10, 40, 90])->map(
            fn ($days) => $this->appointmentFor(null, Carbon::today()->subDays($days), Appointment::STATUS_CONFIRMED, '5555 1234')
        );
        $this->artisan('app:close-stale-appointments')->assertSuccessful();

        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
        foreach ($appointments as $appointment) {
            $this->patchJson("/api/admin/appointments/{$appointment->id}", ['status' => 'no_show'])
                ->assertOk()
                ->assertJsonPath('appointment.auto_closed', false);
        }

        Sanctum::actingAs(User::where('email', 'cliente@creativebarbershop.test')->firstOrFail());
        $this->book('5555 1234')->assertStatus(422)->assertJsonValidationErrors('customer_phone');
    }

    private function book(string $phone, string $time = '10:00')
    {
        $barber = Barber::where('slug', 'diego-marroquin')->firstOrFail();
        $barber->update(['work_days' => [0, 1, 2, 3, 4, 5, 6]]);

        return $this->postJson('/api/appointments', [
            'service_id' => Service::where('slug', 'corte-clasico')->value('id'),
            'barber_id' => $barber->id,
            'date' => Carbon::tomorrow()->toDateString(),
            'start_time' => $time,
            'customer_name' => 'Cliente',
            'customer_phone' => $phone,
        ]);
    }

    private function appointmentFor(?User $user, Carbon $date, string $status, ?string $phone = null): Appointment
    {
        $service = Service::where('slug', 'corte-clasico')->firstOrFail();

        return Appointment::create([
            'user_id' => $user?->id,
            'service_id' => $service->id,
            'barber_id' => Barber::where('slug', 'diego-marroquin')->value('id'),
            'customer_name' => $user?->name ?? 'Invitado',
            'customer_phone' => $phone ?? $user?->phone ?? '5555 0000',
            'customer_email' => $user?->email,
            'date' => $date->toDateString(),
            'start_time' => '10:00:00',
            'end_time' => '10:45:00',
            'price_cents' => $service->price_cents,
            'status' => $status,
        ]);
    }

    private function noShow(string $phone, Carbon $date, ?int $userId = null): Appointment
    {
        return $this->appointmentFor($userId ? User::find($userId) : null, $date, Appointment::STATUS_NO_SHOW, $phone);
    }

    private function completed(User $user, Carbon $date): Appointment
    {
        return $this->appointmentFor($user, $date, Appointment::STATUS_COMPLETED);
    }

    private function client(string $email, bool $reminders = true): User
    {
        return User::create([
            'name' => 'Cliente '.$email,
            'email' => $email,
            'phone' => '4444 '.random_int(1000, 9999),
            'password' => 'ClaveSegura1',
            'role' => User::ROLE_CLIENT,
            'comeback_reminders' => $reminders,
        ]);
    }

    private function siteWith(array $overrides): array
    {
        return array_merge([
            'name' => 'Creative Barber Shop',
            'short_name' => 'Creative Barber Shop',
            'legal_name' => 'Creative Barber Shop S.A.',
            'phone' => '2222 0909',
            'phone_raw' => '+50222220909',
            'whatsapp' => '50222220909',
            'email' => 'hola@creativebarbershop.test',
            'address' => '4a Avenida',
            'city' => 'Guatemala',
            'price_from' => 'Q150',
            'points_per_quetzal' => 1,
        ], $overrides);
    }
}
