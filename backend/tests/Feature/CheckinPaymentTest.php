<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Service;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Al validar se elige el cobro; tarjeta y transferencia llevan el N.º de comprobante. */
class CheckinPaymentTest extends TestCase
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
        Sanctum::actingAs($this->diego);
    }

    private function booking(): Appointment
    {
        $service = Service::where('slug', 'corte-clasico')->firstOrFail();

        return Appointment::create([
            'user_id' => $this->client->id, 'service_id' => $service->id, 'barber_id' => $this->diego->barber_id,
            'customer_name' => $this->client->name, 'customer_phone' => '5555 0004', 'date' => Carbon::today()->toDateString(),
            'start_time' => '10:00:00', 'end_time' => '10:45:00', 'price_cents' => $service->price_cents, 'status' => 'confirmed',
        ]);
    }

    public function test_checkin_requires_choosing_the_payment(): void
    {
        $appointment = $this->booking();

        $this->postJson('/api/barber/checkin', ['code' => $appointment->code])
            ->assertStatus(422)
            ->assertJsonValidationErrors('payment_method');
        $this->assertSame('confirmed', $appointment->refresh()->status);
    }

    public function test_card_and_transfer_require_the_reference_number(): void
    {
        $appointment = $this->booking();

        $this->postJson('/api/barber/checkin', ['code' => $appointment->code, 'payment_method' => 'card'])
            ->assertStatus(422)
            ->assertJsonPath('errors.payment_reference.0', 'Escribí el número de autorización de la tarjeta.');
        $this->postJson('/api/barber/checkin', ['code' => $appointment->code, 'payment_method' => 'transfer', 'payment_reference' => '   '])
            ->assertStatus(422)
            ->assertJsonPath('errors.payment_reference.0', 'Escribí el número de la transferencia.');

        // Nada quedó a medias: ni validado ni con puntos.
        $appointment->refresh();
        $this->assertSame('confirmed', $appointment->status);
        $this->assertSame(0, (int) $appointment->points_awarded);

        $this->postJson('/api/barber/checkin', ['code' => $appointment->code, 'payment_method' => 'transfer', 'payment_reference' => ' TRF-12345 '])
            ->assertOk()
            ->assertJsonPath('appointment.payment_method', 'transfer')
            ->assertJsonPath('appointment.payment_reference', 'TRF-12345');
    }

    public function test_cash_does_not_keep_a_reference(): void
    {
        $appointment = $this->booking();

        $this->postJson('/api/barber/checkin', ['code' => $appointment->code, 'payment_method' => 'cash', 'payment_reference' => '999'])
            ->assertOk()
            ->assertJsonPath('appointment.payment_reference', null);
    }

    public function test_walk_in_also_requires_payment_and_reference(): void
    {
        $payload = [
            'member_code' => $this->client->ensureMemberCode(),
            'service_id' => Service::where('slug', 'corte-clasico')->value('id'),
        ];

        $this->postJson('/api/barber/walk-in', $payload)->assertStatus(422)->assertJsonValidationErrors('payment_method');
        $this->postJson('/api/barber/walk-in', $payload + ['payment_method' => 'card'])->assertStatus(422)->assertJsonValidationErrors('payment_reference');
        $this->assertSame(0, Appointment::where('walk_in', true)->count());

        $this->postJson('/api/barber/walk-in', $payload + ['payment_method' => 'card', 'payment_reference' => 'AUT-4455'])
            ->assertCreated()
            ->assertJsonPath('appointment.payment_reference', 'AUT-4455');
    }

    public function test_cash_desk_payment_also_requires_the_reference(): void
    {
        $appointment = $this->booking();
        $appointment->update(['status' => 'completed']);
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());

        $this->putJson("/api/admin/appointments/{$appointment->id}/payment", ['payment_method' => 'card'])
            ->assertStatus(422)->assertJsonValidationErrors('payment_reference');
        $this->putJson("/api/admin/appointments/{$appointment->id}/payment", ['payment_method' => 'card', 'payment_reference' => 'AUT-1'])
            ->assertOk()->assertJsonPath('appointment.payment_reference', 'AUT-1');
    }
}
