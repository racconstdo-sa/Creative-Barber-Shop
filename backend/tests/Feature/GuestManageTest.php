<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\Service;
use App\Models\WaitlistEntry;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class GuestManageTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Carbon::setTestNow(Carbon::parse('2026-11-19 09:00:00', config('app.timezone')));
        Barber::where('slug', 'diego-marroquin')->update(['work_days' => json_encode([0, 1, 2, 3, 4, 5, 6])]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function book(string $date, string $time = '10:00'): array
    {
        return $this->postJson('/api/appointments', [
            'service_id' => Service::where('slug', 'corte-clasico')->value('id'),
            'barber_id' => Barber::where('slug', 'diego-marroquin')->value('id'),
            'date' => $date,
            'start_time' => $time,
            'customer_name' => 'Invitado',
            'customer_phone' => '5555 1234',
        ])->assertCreated()->json();
    }

    public function test_guest_can_view_and_cancel_with_private_link(): void
    {
        $res = $this->book(Carbon::tomorrow()->toDateString());
        $token = $res['manage_token'];
        $this->assertStringEndsWith('/turno/'.$token, $res['manage_url']);

        // El enlace privado no sale en la consulta pública por código.
        $this->getJson('/api/appointments/'.$res['appointment']['code'])->assertJsonMissingPath('appointment.manage_token');

        $this->getJson("/api/appointments/manage/{$token}")
            ->assertOk()
            ->assertJsonPath('can_cancel', true)
            ->assertJsonPath('appointment.customer_name', 'Invitado');

        WaitlistEntry::create([
            'service_id' => Service::where('slug', 'corte-clasico')->value('id'), 'date' => Carbon::tomorrow(),
            'customer_name' => 'Espera', 'customer_phone' => '4444 1111', 'status' => 'waiting',
        ]);

        $this->deleteJson("/api/appointments/manage/{$token}")->assertOk();
        $this->assertSame(Appointment::STATUS_CANCELLED, Appointment::where('manage_token', $token)->value('status'));
        $this->assertSame('notified', WaitlistEntry::where('customer_name', 'Espera')->value('status'));

        $this->deleteJson("/api/appointments/manage/{$token}")->assertStatus(422);
    }

    public function test_cannot_cancel_inside_policy_window(): void
    {
        $token = $this->book(Carbon::today()->toDateString(), '10:00')['manage_token'];

        $this->getJson("/api/appointments/manage/{$token}")->assertJsonPath('can_cancel', false);
        $this->deleteJson("/api/appointments/manage/{$token}")->assertStatus(422);
    }

    public function test_ics_file(): void
    {
        $res = $this->book(Carbon::tomorrow()->toDateString(), '10:00');

        $ics = $this->get("/api/appointments/manage/{$res['manage_token']}/calendar.ics")
            ->assertOk()
            ->assertHeader('Content-Type', 'text/calendar; charset=utf-8')
            ->getContent();

        // 10:00 en Guatemala (UTC-6) = 16:00 UTC.
        $this->assertStringContainsString('DTSTART:'.Carbon::tomorrow()->format('Ymd').'T160000Z', $ics);
        $this->assertStringContainsString('UID:'.$res['appointment']['code'].'@', $ics);
        $this->assertStringContainsString('BEGIN:VALARM', $ics);
    }

    public function test_unknown_token_is_404(): void
    {
        $this->getJson('/api/appointments/manage/'.str_repeat('x', 40))->assertNotFound();
    }
}
