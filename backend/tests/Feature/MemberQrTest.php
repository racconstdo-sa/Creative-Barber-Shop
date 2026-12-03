<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\AuditLog;
use App\Models\Service;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** QR de cliente: su identificación fija para registrar un servicio sin cita y sumar puntos. */
class MemberQrTest extends TestCase
{
    use RefreshDatabase;

    private User $client;

    private User $diego;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        $this->client = User::where('email', 'cliente@creativebarbershop.test')->firstOrFail();
        $this->diego = User::where('email', 'diego@creativebarbershop.test')->firstOrFail();
        $this->admin = User::where('email', 'admin@creativebarbershop.test')->firstOrFail();
    }

    private function serviceId(string $slug): int
    {
        return (int) Service::where('slug', $slug)->value('id');
    }

    private function memberCode(): string
    {
        return $this->client->ensureMemberCode();
    }

    public function test_every_client_gets_a_unique_member_code_shown_in_their_account(): void
    {
        $this->postJson('/api/auth/register', [
            'name' => 'Nuevo Cliente', 'email' => 'nuevo@example.com', 'phone' => '5555 4321',
            'password' => 'secret12345', 'password_confirmation' => 'secret12345',
        ])->assertSuccessful();
        $new = User::where('email', 'nuevo@example.com')->firstOrFail();
        $this->assertMatchesRegularExpression('/^CB-C-[A-HJ-NP-Z2-9]{8}$/', $new->member_code);

        Sanctum::actingAs($this->client);
        $code = $this->getJson('/api/account')->assertOk()->json('member_code');
        $this->assertMatchesRegularExpression('/^CB-C-[A-HJ-NP-Z2-9]{8}$/', $code);
        $this->assertNotSame($new->member_code, $code);
        // Es fijo: no cambia entre visitas.
        $this->assertSame($code, $this->getJson('/api/account')->json('member_code'));

        // El equipo no tiene QR de cliente.
        Sanctum::actingAs($this->diego);
        $this->assertNull($this->getJson('/api/account')->json('member_code'));
    }

    public function test_scanning_the_client_qr_shows_the_client_and_services(): void
    {
        Sanctum::actingAs($this->diego);

        $this->getJson('/api/barber/clients/'.strtolower($this->memberCode()))
            ->assertOk()
            ->assertJsonPath('client.name', $this->client->name)
            ->assertJsonPath('client.points', $this->client->pointsBalance())
            ->assertJsonPath('today_appointment', null)
            ->assertJsonPath('barbers', [])
            ->assertJsonFragment(['name' => 'Corte clásico']);

        $this->getJson('/api/barber/clients/CB-C-NOEXISTE')->assertNotFound();
    }

    public function test_scanning_warns_if_the_client_has_an_appointment_today(): void
    {
        $appointment = Appointment::create([
            'user_id' => $this->client->id, 'service_id' => $this->serviceId('corte-clasico'), 'barber_id' => $this->diego->barber_id,
            'customer_name' => $this->client->name, 'customer_phone' => '5555 0004', 'date' => Carbon::today()->toDateString(),
            'start_time' => '15:00:00', 'end_time' => '15:45:00', 'price_cents' => 15000, 'status' => 'confirmed',
        ]);
        Sanctum::actingAs($this->diego);

        $this->getJson('/api/barber/clients/'.$this->memberCode())
            ->assertJsonPath('today_appointment.code', $appointment->code)
            ->assertJsonPath('today_appointment.start_time', '15:00');
    }

    public function test_walk_in_registers_the_service_and_adds_the_points(): void
    {
        $before = $this->client->pointsBalance();
        Sanctum::actingAs($this->diego);

        $response = $this->postJson('/api/barber/walk-in', [
            'member_code' => $this->memberCode(),
            'service_id' => $this->serviceId('corte-clasico'),
            'extra_service_ids' => [$this->serviceId('perfilado-barba')],
            'payment_method' => 'cash',
        ])->assertCreated()
            ->assertJsonPath('points_awarded', 240)
            ->assertJsonPath('message', "Servicio registrado. +240 puntos para {$this->client->name}.")
            ->assertJsonPath('appointment.walk_in', true)
            ->assertJsonPath('appointment.status', 'completed')
            ->assertJsonPath('appointment.price_cents', 24000)
            ->assertJsonPath('appointment.paid_cents', 24000)
            ->assertJsonPath('appointment.extras.0.name', 'Perfilado de barba');

        $appointment = Appointment::where('code', $response->json('appointment.code'))->firstOrFail();
        $this->assertSame($this->client->id, $appointment->user_id);
        $this->assertSame($this->diego->barber_id, $appointment->barber_id);
        $this->assertTrue($appointment->date->isToday());
        $this->assertSame($before + 240, $this->client->pointsBalance());
        $this->assertTrue(AuditLog::where('action', 'appointment.walk_in')->where('user_id', $this->diego->id)->exists());

        // Aparece en la agenda del barbero de hoy y en el historial del cliente.
        $this->assertContains($appointment->code, collect($this->getJson('/api/barber/agenda')->json('appointments'))->pluck('code'));
    }

    public function test_scanning_twice_in_a_row_does_not_register_the_service_twice(): void
    {
        Sanctum::actingAs($this->diego);
        $payload = ['member_code' => $this->memberCode(), 'service_id' => $this->serviceId('corte-clasico'), 'payment_method' => 'cash'];

        $this->postJson('/api/barber/walk-in', $payload)->assertCreated();
        $this->postJson('/api/barber/walk-in', $payload)
            ->assertStatus(422)
            ->assertJsonPath('errors.member_code.0', 'Ya registraste un servicio para este cliente hace un momento.');

        $this->travel(3)->minutes();
        $this->postJson('/api/barber/walk-in', $payload)->assertCreated();
    }

    public function test_admin_without_barber_must_choose_who_attended(): void
    {
        Sanctum::actingAs($this->admin);
        $payload = ['member_code' => $this->memberCode(), 'service_id' => $this->serviceId('corte-clasico'), 'payment_method' => 'cash'];

        $this->assertNotEmpty($this->getJson('/api/barber/clients/'.$this->memberCode())->json('barbers'));

        $this->postJson('/api/barber/walk-in', $payload)->assertStatus(422)->assertJsonValidationErrors('barber_id');
        $this->postJson('/api/barber/walk-in', $payload + ['barber_id' => $this->diego->barber_id])
            ->assertCreated()
            ->assertJsonPath('appointment.barber.id', $this->diego->barber_id);
    }

    public function test_inactive_services_and_staff_codes_are_rejected(): void
    {
        Sanctum::actingAs($this->diego);
        Service::whereKey($this->serviceId('perfilado-barba'))->update(['is_active' => false]);

        $this->postJson('/api/barber/walk-in', ['member_code' => $this->memberCode(), 'service_id' => $this->serviceId('perfilado-barba'), 'payment_method' => 'cash'])
            ->assertStatus(422)->assertJsonValidationErrors('service_id');

        // Un código de turno no sirve como QR de cliente.
        $this->getJson('/api/barber/clients/CB-ABC123')->assertNotFound();

        Sanctum::actingAs($this->client);
        $this->getJson('/api/barber/clients/'.$this->memberCode())->assertForbidden();
    }
}
