<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\AuditLog;
use App\Models\LoyaltyTransaction;
use App\Models\Service;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** El cliente cambia de servicio o agrega otro en la silla, autorizado por el barbero. */
class AppointmentAdjustTest extends TestCase
{
    use RefreshDatabase;

    private User $client;

    private User $diego;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        $this->client = User::where('email', 'cliente@creativebarbershop.test')->firstOrFail();
        $this->diego = User::where('email', 'diego@creativebarbershop.test')->firstOrFail();
    }

    private function service(string $slug): Service
    {
        return Service::where('slug', $slug)->firstOrFail();
    }

    /** Corte clásico (Q150, 45 min) hoy a las 10:00 con Diego. */
    private function booking(array $overrides = []): Appointment
    {
        $service = $this->service('corte-clasico');

        return Appointment::create($overrides + [
            'user_id' => $this->client->id,
            'service_id' => $service->id,
            'barber_id' => $this->diego->barber_id,
            'customer_name' => $this->client->name,
            'customer_phone' => '5555 0004',
            'date' => Carbon::today()->toDateString(),
            'start_time' => '10:00:00',
            'end_time' => '10:45:00',
            'price_cents' => $service->price_cents,
            'points_expected' => 150,
            'status' => 'confirmed',
        ]);
    }

    public function test_lookup_shows_the_appointment_services_and_next_booking(): void
    {
        $appointment = $this->booking();
        $this->booking(['start_time' => '11:00:00', 'end_time' => '11:45:00', 'customer_name' => 'Siguiente', 'user_id' => null]);

        Sanctum::actingAs($this->diego);
        $this->getJson("/api/barber/appointments/{$appointment->code}")
            ->assertOk()
            ->assertJsonPath('action', 'checkin')
            ->assertJsonPath('appointment.service.slug', 'corte-clasico')
            ->assertJsonPath('points_per_quetzal', 1)
            ->assertJsonPath('next_appointment.start_time', '11:00')
            ->assertJsonPath('next_appointment.customer_name', 'Siguiente')
            ->assertJsonFragment(['name' => 'Perfilado de barba']);
    }

    public function test_lookup_rejects_another_barbers_appointment(): void
    {
        $appointment = $this->booking();
        Sanctum::actingAs(User::where('email', 'sofia@creativebarbershop.test')->firstOrFail());

        $this->getJson("/api/barber/appointments/{$appointment->code}")->assertForbidden();
    }

    public function test_checkin_can_change_the_service_and_points_follow_the_new_price(): void
    {
        $start = $this->client->pointsBalance();
        $appointment = $this->booking();
        $fade = $this->service('fade-degradado');

        Sanctum::actingAs($this->diego);
        $this->postJson('/api/barber/checkin', ['payment_method' => 'cash', 'code' => $appointment->code, 'service_id' => $fade->id])
            ->assertOk()
            ->assertJsonPath('points_awarded', 160)
            ->assertJsonPath('appointment.service.slug', 'fade-degradado')
            ->assertJsonPath('appointment.price_cents', 16000);

        $appointment->refresh();
        $this->assertSame($fade->id, $appointment->service_id);
        $this->assertSame(160, $appointment->points_awarded);
        $this->assertSame($start + 160, $this->client->pointsBalance());

        $log = AuditLog::where('action', 'appointment.service_adjusted')->firstOrFail();
        $this->assertSame($this->diego->id, $log->user_id);
        $this->assertSame('Corte clásico', $log->before['service']);
        $this->assertSame('Fade / degradado', $log->after['service']);
    }

    public function test_checkin_can_add_services_total_time_and_points_include_them(): void
    {
        $start = $this->client->pointsBalance();
        $appointment = $this->booking();
        $beard = $this->service('perfilado-barba');

        Sanctum::actingAs($this->diego);
        $this->postJson('/api/barber/checkin', ['payment_method' => 'cash', 
            'code' => $appointment->code,
            'extra_service_ids' => [$beard->id],
            'payment_method' => 'cash',
        ])
            ->assertOk()
            ->assertJsonPath('points_awarded', 240)
            ->assertJsonPath('appointment.price_cents', 24000)
            ->assertJsonPath('appointment.end_time', '11:15')
            ->assertJsonPath('appointment.extras.0.name', 'Perfilado de barba')
            ->assertJsonPath('appointment.extras.0.price_cents', 9000)
            // El cobro toma el total con el extra.
            ->assertJsonPath('appointment.paid_cents', 24000);

        $this->assertSame($start + 240, $this->client->pointsBalance());
    }

    public function test_extras_can_be_added_the_same_day_after_checkin_awarding_only_the_difference(): void
    {
        $start = $this->client->pointsBalance();
        $appointment = $this->booking();
        Sanctum::actingAs($this->diego);
        $this->postJson('/api/barber/checkin', ['payment_method' => 'cash', 'code' => $appointment->code])->assertJsonPath('points_awarded', 150);

        $this->getJson("/api/barber/appointments/{$appointment->code}")->assertJsonPath('action', 'add_extras');

        $this->postJson("/api/barber/appointments/{$appointment->code}/extras", [
            'extra_service_ids' => [$this->service('perfilado-barba')->id],
        ])
            ->assertOk()
            ->assertJsonPath('points_added', 90)
            ->assertJsonPath('appointment.price_cents', 24000)
            ->assertJsonPath('appointment.points_awarded', 240);

        $this->assertSame($start + 240, $this->client->pointsBalance());
        $this->assertTrue(LoyaltyTransaction::where('reason', 'Servicio agregado · Perfilado de barba')->where('points', 90)->exists());
        $this->assertTrue(AuditLog::where('action', 'appointment.extras_added')->exists());
    }

    public function test_extras_after_checkin_are_added_to_the_recorded_payment(): void
    {
        $appointment = $this->booking();
        Sanctum::actingAs($this->diego);
        $this->postJson('/api/barber/checkin', ['code' => $appointment->code, 'payment_method' => 'cash'])->assertOk();

        $message = $this->postJson("/api/barber/appointments/{$appointment->code}/extras", [
            'extra_service_ids' => [$this->service('perfilado-barba')->id],
        ])->assertOk()->json('message');

        $this->assertStringContainsString('El cobro en efectivo quedó en Q240.00', $message);
        $this->assertSame(24000, $appointment->refresh()->paid_cents);
    }

    public function test_extras_cannot_be_added_before_checkin_through_the_after_endpoint_or_on_another_day(): void
    {
        $appointment = $this->booking();
        $beard = $this->service('perfilado-barba')->id;
        Sanctum::actingAs($this->diego);

        $this->postJson("/api/barber/appointments/{$appointment->code}/extras", ['extra_service_ids' => [$beard]])
            ->assertStatus(422)
            ->assertJsonValidationErrors('code');

        $yesterday = $this->booking(['date' => Carbon::yesterday()->toDateString(), 'status' => 'completed']);
        $this->postJson("/api/barber/appointments/{$yesterday->code}/extras", ['extra_service_ids' => [$beard]])
            ->assertStatus(422)
            ->assertJsonPath('errors.code.0', 'Ese turno no es de hoy.');
    }

    public function test_inactive_services_cannot_be_used(): void
    {
        $appointment = $this->booking();
        $beard = $this->service('perfilado-barba');
        $beard->update(['is_active' => false]);

        Sanctum::actingAs($this->diego);
        $this->postJson('/api/barber/checkin', ['payment_method' => 'cash', 'code' => $appointment->code, 'extra_service_ids' => [$beard->id]])
            ->assertStatus(422);

        $this->assertSame('confirmed', $appointment->refresh()->status);
        $this->assertSame(0, $appointment->extras()->count());
    }

    public function test_admin_changing_the_main_service_keeps_the_extras(): void
    {
        // El admin pasa por el control de horario: el día es laborable y todavía no llegó la hora.
        Carbon::setTestNow(Carbon::today()->setTime(8, 0));
        $this->diego->barber->update(['work_days' => [0, 1, 2, 3, 4, 5, 6]]);
        $appointment = $this->booking();
        Sanctum::actingAs($this->diego);
        $this->postJson('/api/barber/checkin', ['payment_method' => 'cash', 'code' => $appointment->code, 'extra_service_ids' => [$this->service('perfilado-barba')->id]])->assertOk();

        Sanctum::actingAs(User::where('role', 'admin')->firstOrFail());
        $this->patchJson("/api/admin/appointments/{$appointment->id}", ['service_id' => $this->service('fade-degradado')->id])
            ->assertOk();

        $appointment->refresh();
        $this->assertSame(16000 + 9000, $appointment->price_cents);
        $this->assertSame('11:15', substr($appointment->end_time, 0, 5));
        Carbon::setTestNow();
    }
}
