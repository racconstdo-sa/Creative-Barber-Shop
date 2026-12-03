<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\Service;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Si alguien del equipo reserva para un cliente, los puntos son del cliente, no del que reservó. */
class StaffBookingPointsTest extends TestCase
{
    use RefreshDatabase;

    private User $client;

    private User $admin;

    private User $diego;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        $this->client = User::where('email', 'cliente@creativebarbershop.test')->firstOrFail();
        $this->admin = User::where('email', 'admin@creativebarbershop.test')->firstOrFail();
        $this->diego = User::where('email', 'diego@creativebarbershop.test')->firstOrFail();
        Barber::whereKey($this->diego->barber_id)->update(['work_days' => [0, 1, 2, 3, 4, 5, 6]]);
    }

    private function bookAs(User $actor, array $customer, string $time = '10:00')
    {
        Sanctum::actingAs($actor);

        return $this->postJson('/api/appointments', $customer + [
            'service_id' => Service::where('slug', 'corte-clasico')->value('id'),
            'barber_id' => $this->diego->barber_id,
            'date' => Carbon::tomorrow()->toDateString(),
            'start_time' => $time,
            'customer_name' => 'Cliente Demo',
        ]);
    }

    /** Simula que llegó el día del turno y Diego escanea el QR. */
    private function checkin(string $code)
    {
        Appointment::where('code', $code)->update(['date' => Carbon::today()->toDateString()]);
        Sanctum::actingAs($this->diego);

        return $this->postJson('/api/barber/checkin', ['payment_method' => 'cash', 'code' => $code]);
    }

    public function test_staff_booking_with_the_clients_email_gives_the_points_to_the_client(): void
    {
        $clientBefore = $this->client->pointsBalance();

        $response = $this->bookAs($this->admin, ['customer_phone' => '4444 9999', 'customer_email' => 'CLIENTE@creativebarbershop.test'])
            ->assertCreated()
            ->assertJsonPath('customer_account.name', $this->client->name);
        $code = $response->json('appointment.code');

        $this->assertSame($this->client->id, Appointment::where('code', $code)->value('user_id'));

        // El turno aparece en Mi cuenta del cliente (con su QR), no en la del admin.
        Sanctum::actingAs($this->client);
        $this->assertContains($code, collect($this->getJson('/api/account')->json('upcoming'))->pluck('code'));

        $this->checkin($code)->assertOk()->assertJsonPath('points_awarded', 150);
        $this->assertSame($clientBefore + 150, $this->client->pointsBalance());
        $this->assertSame(0, $this->admin->pointsBalance());
    }

    public function test_staff_booking_matches_the_client_by_phone_in_any_format(): void
    {
        $code = $this->bookAs($this->diego, ['customer_phone' => '5555-0004'])
            ->assertCreated()
            ->assertJsonPath('customer_account.email', 'cliente@creativebarbershop.test')
            ->json('appointment.code');

        $this->assertSame($this->client->id, Appointment::where('code', $code)->value('user_id'));
    }

    public function test_walk_in_without_account_gets_points_if_they_register_before_the_checkin(): void
    {
        $code = $this->bookAs($this->admin, ['customer_phone' => '5555 7777', 'customer_email' => 'nuevo@example.com'])
            ->assertCreated()
            ->assertJsonPath('customer_account', null)
            ->json('appointment.code');
        $this->assertNull(Appointment::where('code', $code)->value('user_id'));

        // Se registra después con el mismo teléfono.
        $newClient = User::create([
            'name' => 'Cliente Nuevo', 'email' => 'otro@example.com', 'phone' => '+502 5555-7777',
            'password' => 'secret123', 'role' => User::ROLE_CLIENT,
        ]);

        $this->checkin($code)->assertOk()->assertJsonPath('points_awarded', 150)
            ->assertJsonPath('message', 'Validado. +150 puntos para Cliente Nuevo.');
        $this->assertSame(150, $newClient->pointsBalance());
    }

    public function test_walk_in_without_any_account_does_not_give_points_to_anyone(): void
    {
        $code = $this->bookAs($this->admin, ['customer_phone' => '5555 8888'])->assertCreated()->json('appointment.code');

        $this->checkin($code)->assertOk()
            ->assertJsonPath('points_awarded', 0)
            ->assertJsonPath('message', 'Validado. El cliente no tiene cuenta, no se acreditaron puntos.');
        $this->assertSame(0, $this->admin->pointsBalance());
    }

    public function test_old_bookings_saved_under_the_staff_account_are_fixed_at_checkin(): void
    {
        $code = $this->bookAs($this->admin, ['customer_phone' => '5555 0004'])->assertCreated()->json('appointment.code');
        // Como quedaban antes del arreglo: a nombre del admin.
        Appointment::where('code', $code)->update(['user_id' => $this->admin->id]);
        $clientBefore = $this->client->pointsBalance();

        $this->checkin($code)->assertOk()->assertJsonPath('points_awarded', 150);

        $this->assertSame($this->client->id, Appointment::where('code', $code)->value('user_id'));
        $this->assertSame($clientBefore + 150, $this->client->pointsBalance());
        $this->assertSame(0, $this->admin->pointsBalance());
    }

    public function test_a_phone_shared_by_two_accounts_is_not_guessed(): void
    {
        User::create([
            'name' => 'Otro con el mismo teléfono', 'email' => 'mismo@example.com', 'phone' => '55550004',
            'password' => 'secret123', 'role' => User::ROLE_CLIENT,
        ]);

        $this->bookAs($this->admin, ['customer_phone' => '5555 0004'])
            ->assertCreated()
            ->assertJsonPath('customer_account', null);
    }

    public function test_a_client_booking_for_themselves_keeps_their_own_account(): void
    {
        $code = $this->bookAs($this->client, ['customer_phone' => '1111 2222', 'customer_email' => 'otro@correo.com'])
            ->assertCreated()
            ->assertJsonMissingPath('customer_account.name')
            ->json('appointment.code');

        $this->assertSame($this->client->id, Appointment::where('code', $code)->value('user_id'));
    }
}
