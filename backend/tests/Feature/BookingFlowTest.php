<?php

namespace Tests\Feature;

use App\Models\Barber;
use App\Models\LoyaltyTransaction;
use App\Models\Reward;
use App\Models\Service;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BookingFlowTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
    }

    public function test_booking_creates_an_appointment_and_blocks_the_slot(): void
    {
        $service = Service::where('slug', 'corte-clasico')->firstOrFail();
        $barber = Barber::where('slug', 'diego-marroquin')->firstOrFail();
        $barber->update(['work_days' => [0, 1, 2, 3, 4, 5, 6]]);

        $payload = [
            'service_id' => $service->id,
            'barber_id' => $barber->id,
            'date' => Carbon::tomorrow()->toDateString(),
            'start_time' => '10:00',
            'customer_name' => 'Ana Pérez',
            'customer_phone' => '5555 1234',
            'customer_email' => 'ana@example.com',
        ];

        $response = $this->postJson('/api/appointments', $payload);

        $response->assertCreated()
            ->assertJsonPath('appointment.service.slug', 'corte-clasico')
            ->assertJsonPath('appointment.start_time', '10:00')
            ->assertJsonPath('points_to_earn', 150);

        $code = $response->json('appointment.code');
        $this->assertMatchesRegularExpression('/^CB-[A-Z0-9]{6}$/', $code);

        $this->postJson('/api/appointments', $payload)
            ->assertStatus(422)
            ->assertJsonValidationErrors('start_time');

        $this->getJson("/api/appointments/{$code}")
            ->assertOk()
            ->assertJsonPath('appointment.code', $code);
    }

    public function test_barber_checkin_awards_points_and_customer_can_redeem(): void
    {
        $client = User::where('email', 'cliente@creativebarbershop.test')->firstOrFail();
        $barberUser = User::where('email', 'sofia@creativebarbershop.test')->firstOrFail();
        $service = Service::where('slug', 'corte-barba')->firstOrFail();

        $appointment = \App\Models\Appointment::create([
            'user_id' => $client->id,
            'service_id' => $service->id,
            'barber_id' => $barberUser->barber_id,
            'customer_name' => $client->name,
            'customer_phone' => '5555 0004',
            'date' => Carbon::today()->toDateString(),
            'start_time' => '12:00:00',
            'end_time' => '13:00:00',
            'price_cents' => $service->price_cents,
            'status' => 'confirmed',
        ]);

        Sanctum::actingAs($barberUser);

        $this->postJson('/api/barber/checkin', ['code' => $appointment->code])
            ->assertOk()
            ->assertJsonPath('points_awarded', 200);

        $this->postJson('/api/barber/checkin', ['code' => $appointment->code])
            ->assertStatus(422);

        $this->assertDatabaseHas('appointments', [
            'id' => $appointment->id,
            'status' => 'completed',
            'points_awarded' => 200,
        ]);

        LoyaltyTransaction::create([
            'user_id' => $client->id,
            'points' => 800,
            'reason' => 'Ajuste de prueba',
        ]);

        $reward = Reward::where('slug', 'corte-clasico-gratis')->firstOrFail();
        $initial = $client->fresh()->pointsBalance();

        Sanctum::actingAs($client);

        $this->getJson('/api/account')
            ->assertOk()
            ->assertJsonPath('balance', $initial);

        $response = $this->postJson('/api/account/redeem', ['reward_id' => $reward->id])
            ->assertCreated()
            ->assertJsonPath('balance', $initial - $reward->points_cost);

        $redemptionCode = $response->json('redemption.code');

        Sanctum::actingAs($barberUser);

        $this->postJson('/api/barber/redeem', ['code' => $redemptionCode])
            ->assertOk();

        $this->assertDatabaseHas('redemptions', ['code' => $redemptionCode, 'status' => 'used']);
    }
}
