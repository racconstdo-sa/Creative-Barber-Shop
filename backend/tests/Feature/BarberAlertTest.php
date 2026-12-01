<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\NotificationLog;
use App\Models\Service;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BarberAlertTest extends TestCase
{
    use RefreshDatabase;

    private User $diegoUser;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Carbon::setTestNow(Carbon::parse('2026-11-19 09:00:00', config('app.timezone')));
        Barber::query()->update(['work_days' => json_encode([0, 1, 2, 3, 4, 5, 6])]);
        $this->diegoUser = User::where('email', 'diego@creativebarbershop.test')->firstOrFail();
        $this->diegoUser->update(['phone' => '5555 0000']);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function book(string $barber = 'diego-marroquin'): Appointment
    {
        $code = $this->postJson('/api/appointments', [
            'service_id' => Service::where('slug', 'corte-clasico')->value('id'),
            'barber_id' => Barber::where('slug', $barber)->value('id'),
            'date' => Carbon::tomorrow()->toDateString(),
            'start_time' => '10:00',
            'customer_name' => 'Ana Pérez',
            'customer_phone' => '4444 1111',
        ])->assertCreated()->json('appointment.code');

        return Appointment::where('code', $code)->firstOrFail();
    }

    private function alerts(string $type): int
    {
        return NotificationLog::where('type', $type)->where('user_id', $this->diegoUser->id)->count();
    }

    public function test_barber_hears_about_new_cancelled_and_moved_appointments(): void
    {
        $appointment = $this->book();
        $this->assertSame(1, $this->alerts('barber.appointment_created'));
        $this->assertStringContainsString('Ana Pérez', NotificationLog::where('type', 'barber.appointment_created')->value('body'));

        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
        $this->patchJson("/api/admin/appointments/{$appointment->id}", ['start_time' => '15:00'])->assertOk();
        $this->assertSame(1, $this->alerts('barber.appointment_moved'));

        $this->patchJson("/api/admin/appointments/{$appointment->id}", ['status' => 'cancelled'])->assertOk();
        $this->assertSame(1, $this->alerts('barber.appointment_cancelled'));
    }

    public function test_reassigning_notifies_old_and_new_barber(): void
    {
        $appointment = $this->book();
        $sofiaUser = User::where('email', 'sofia@creativebarbershop.test')->firstOrFail();

        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
        $this->patchJson("/api/admin/appointments/{$appointment->id}", ['barber_id' => $sofiaUser->barber_id])->assertOk();

        $this->assertSame(1, $this->alerts('barber.appointment_cancelled'));
        $this->assertSame(1, NotificationLog::where('type', 'barber.appointment_created')
            ->where('user_id', $sofiaUser->id)->where('related_id', $appointment->id)->count());
    }

    public function test_no_alert_when_turned_off_or_self_made(): void
    {
        Sanctum::actingAs($this->diegoUser);
        $this->patchJson('/api/account/preferences', ['barber_alerts' => false])->assertOk()->assertJsonPath('user.barber_alerts', false);
        $this->book();
        $this->assertSame(0, $this->alerts('barber.appointment_created'));

        $this->diegoUser->update(['barber_alerts' => true]);
        // Reserva hecha por el propio barbero (sesión de Diego): no se avisa a sí mismo.
        Sanctum::actingAs($this->diegoUser->fresh());
        $this->postJson('/api/appointments', [
            'service_id' => Service::where('slug', 'corte-clasico')->value('id'),
            'barber_id' => $this->diegoUser->barber_id,
            'date' => Carbon::tomorrow()->toDateString(),
            'start_time' => '12:00',
            'customer_name' => 'Walk-in',
            'customer_phone' => '4444 2222',
        ])->assertCreated();
        $this->assertSame(0, $this->alerts('barber.appointment_created'));
    }
}
