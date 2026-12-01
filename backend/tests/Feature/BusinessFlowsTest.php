<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\BarberBlock;
use App\Models\Order;
use App\Models\Product;
use App\Models\Reward;
use App\Models\Service;
use App\Models\Setting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BusinessFlowsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Carbon::setTestNow(Carbon::parse('2026-11-19 09:00:00', config('app.timezone')));
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_booking_points_respect_settings_multiplier(): void
    {
        $site = Setting::site();
        $site['points_per_quetzal'] = 2;
        Setting::saveSite($site);

        $service = Service::where('slug', 'corte-clasico')->firstOrFail();
        $barber = Barber::where('slug', 'diego-marroquin')->firstOrFail();
        $barber->update(['work_days' => [0, 1, 2, 3, 4, 5, 6]]);

        $date = Carbon::tomorrow()->toDateString();
        $response = $this->postJson('/api/appointments', [
            'service_id' => $service->id,
            'barber_id' => $barber->id,
            'date' => $date,
            'start_time' => '10:00',
            'customer_name' => 'Ana Pérez',
            'customer_phone' => '5555 1234',
        ]);

        $response->assertCreated()->assertJsonPath('points_to_earn', 300);
        $this->assertDatabaseHas('appointments', [
            'code' => $response->json('appointment.code'),
            'points_expected' => 300,
        ]);
    }

    public function test_customer_cannot_cancel_within_policy_window_but_can_reschedule_earlier_appointment(): void
    {
        $client = User::where('email', 'cliente@creativebarbershop.test')->firstOrFail();
        $service = Service::where('slug', 'corte-clasico')->firstOrFail();
        $barber = Barber::where('slug', 'diego-marroquin')->firstOrFail();
        $barber->update(['work_days' => [0, 1, 2, 3, 4, 5, 6]]);

        Sanctum::actingAs($client);

        $soon = Appointment::create([
            'user_id' => $client->id,
            'service_id' => $service->id,
            'barber_id' => $barber->id,
            'customer_name' => $client->name,
            'customer_phone' => $client->phone,
            'customer_email' => $client->email,
            'date' => Carbon::today()->toDateString(),
            'start_time' => '10:30:00',
            'end_time' => '11:15:00',
            'price_cents' => $service->price_cents,
            'points_expected' => 150,
            'status' => Appointment::STATUS_CONFIRMED,
        ]);

        $this->deleteJson("/api/account/appointments/{$soon->code}")
            ->assertStatus(422);

        $futureDate = Carbon::tomorrow()->toDateString();
        $future = Appointment::create([
            'user_id' => $client->id,
            'service_id' => $service->id,
            'barber_id' => $barber->id,
            'customer_name' => $client->name,
            'customer_phone' => $client->phone,
            'customer_email' => $client->email,
            'date' => $futureDate,
            'start_time' => '10:00:00',
            'end_time' => '10:45:00',
            'price_cents' => $service->price_cents,
            'points_expected' => 150,
            'status' => Appointment::STATUS_CONFIRMED,
        ]);

        $this->putJson("/api/account/appointments/{$future->code}", [
            'service_id' => $service->id,
            'barber_id' => $barber->id,
            'date' => $futureDate,
            'start_time' => '11:00',
        ])->assertOk()
            ->assertJsonPath('appointment.start_time', '11:00');

        $this->assertDatabaseHas('appointments', [
            'id' => $future->id,
            'start_time' => '11:00:00',
        ]);
    }

    public function test_customer_can_cancel_pending_order_and_stock_is_restored(): void
    {
        $client = User::where('email', 'cliente@creativebarbershop.test')->firstOrFail();
        $product = Product::where('is_active', true)->where('stock', '>', 2)->firstOrFail();
        $initialStock = $product->stock;

        Sanctum::actingAs($client);

        $create = $this->postJson('/api/orders', [
            'customer_name' => $client->name,
            'customer_phone' => $client->phone,
            'customer_email' => $client->email,
            'items' => [['product_id' => $product->id, 'quantity' => 2]],
        ])->assertCreated();

        $code = $create->json('order.code');
        $this->assertDatabaseHas('products', ['id' => $product->id, 'stock' => $initialStock - 2]);

        $this->deleteJson("/api/account/orders/{$code}")
            ->assertOk()
            ->assertJsonPath('order.status', 'cancelled');

        $this->assertDatabaseHas('products', ['id' => $product->id, 'stock' => $initialStock]);
    }

    public function test_admin_can_manage_order_status_transitions(): void
    {
        $admin = User::where('email', 'admin@creativebarbershop.test')->firstOrFail();
        $product = Product::where('is_active', true)->where('stock', '>', 1)->firstOrFail();
        $initialStock = $product->stock;

        $create = $this->postJson('/api/orders', [
            'customer_name' => 'Invitado',
            'customer_phone' => '5555 9999',
            'items' => [['product_id' => $product->id, 'quantity' => 1]],
        ])->assertCreated();

        $code = $create->json('order.code');
        $order = Order::where('code', $code)->firstOrFail();

        Sanctum::actingAs($admin);

        $this->patchJson("/api/admin/orders/{$order->id}/status", ['status' => 'delivered'])
            ->assertStatus(422);

        $this->patchJson("/api/admin/orders/{$order->id}/status", ['status' => 'ready'])
            ->assertOk()
            ->assertJsonPath('order.status', 'ready');

        $this->patchJson("/api/admin/orders/{$order->id}/status", ['status' => 'delivered'])
            ->assertOk()
            ->assertJsonPath('order.status', 'delivered');

        $this->assertDatabaseHas('products', ['id' => $product->id, 'stock' => $initialStock - 1]);
    }

    public function test_admin_can_crud_rewards(): void
    {
        $admin = User::where('email', 'admin@creativebarbershop.test')->firstOrFail();
        Sanctum::actingAs($admin);

        $create = $this->postJson('/api/admin/rewards', [
            'name' => 'Premio Prueba',
            'description' => 'Desc',
            'points_cost' => 500,
            'stock' => 3,
            'is_active' => true,
            'sort' => 10,
        ])->assertCreated()
            ->assertJsonPath('data.name', 'Premio Prueba');

        $id = $create->json('data.id');

        $this->putJson("/api/admin/rewards/{$id}", [
            'name' => 'Premio Editado',
            'description' => 'Desc 2',
            'points_cost' => 550,
            'stock' => 2,
            'is_active' => true,
            'sort' => 11,
        ])->assertOk()
            ->assertJsonPath('data.name', 'Premio Editado')
            ->assertJsonPath('data.points_cost', 550);

        $this->deleteJson("/api/admin/rewards/{$id}")
            ->assertOk();

        $this->assertDatabaseHas('rewards', ['id' => $id, 'is_active' => false]);
    }

    public function test_public_appointment_lookup_does_not_expose_personal_data(): void
    {
        $service = Service::where('slug', 'corte-clasico')->firstOrFail();
        $barber = Barber::where('slug', 'diego-marroquin')->firstOrFail();
        $barber->update(['work_days' => [0, 1, 2, 3, 4, 5, 6]]);

        $response = $this->postJson('/api/appointments', [
            'service_id' => $service->id,
            'barber_id' => $barber->id,
            'date' => Carbon::tomorrow()->toDateString(),
            'start_time' => '10:00',
            'customer_name' => 'Ana Pérez',
            'customer_phone' => '5555 1234',
            'customer_email' => 'ana@example.com',
            'notes' => 'secreta',
        ])->assertCreated();

        $code = $response->json('appointment.code');
        $lookup = $this->getJson("/api/appointments/{$code}")->assertOk();

        $lookup->assertJsonMissingPath('appointment.customer_name');
        $lookup->assertJsonMissingPath('appointment.customer_phone');
        $lookup->assertJsonMissingPath('appointment.notes');
    }

    public function test_barber_block_prevents_booking_and_admin_can_manage_blocks(): void
    {
        $admin = User::where('email', 'admin@creativebarbershop.test')->firstOrFail();
        $service = Service::where('slug', 'corte-clasico')->firstOrFail();
        $barber = Barber::where('slug', 'diego-marroquin')->firstOrFail();
        $barber->update(['work_days' => [0, 1, 2, 3, 4, 5, 6]]);
        $date = Carbon::tomorrow()->toDateString();

        Sanctum::actingAs($admin);
        $create = $this->postJson('/api/admin/barber-blocks', [
            'barber_id' => $barber->id,
            'date' => $date,
            'start_time' => '10:00',
            'end_time' => '12:00',
            'reason' => 'Capacitación',
        ])->assertCreated()->assertJsonPath('data.reason', 'Capacitación');

        $blockId = $create->json('data.id');
        $this->assertDatabaseHas('barber_blocks', ['id' => $blockId, 'barber_id' => $barber->id]);

        $slots = $this->getJson("/api/barbers/{$barber->slug}/availability?service_id={$service->id}&date={$date}")
            ->assertOk()
            ->json('slots');
        $this->assertNotContains('10:00', $slots);
        $this->assertNotContains('11:30', $slots);

        $this->postJson('/api/appointments', [
            'service_id' => $service->id,
            'barber_id' => $barber->id,
            'date' => $date,
            'start_time' => '10:00',
            'customer_name' => 'Ana Pérez',
            'customer_phone' => '5555 1234',
        ])->assertStatus(422);

        $this->deleteJson("/api/admin/barber-blocks/{$blockId}")->assertOk();
        $this->assertDatabaseMissing('barber_blocks', ['id' => $blockId]);

        $slotsAfter = $this->getJson("/api/barbers/{$barber->slug}/availability?service_id={$service->id}&date={$date}")->json('slots');
        $this->assertContains('10:00', $slotsAfter);
    }

    public function test_full_day_barber_block_removes_all_slots(): void
    {
        $service = Service::where('slug', 'corte-clasico')->firstOrFail();
        $barber = Barber::where('slug', 'diego-marroquin')->firstOrFail();
        $barber->update(['work_days' => [0, 1, 2, 3, 4, 5, 6]]);
        $date = Carbon::tomorrow()->toDateString();

        BarberBlock::create([
            'barber_id' => $barber->id,
            'date' => $date,
            'start_time' => null,
            'end_time' => null,
            'reason' => 'Vacaciones',
        ]);

        $slots = $this->getJson("/api/barbers/{$barber->slug}/availability?service_id={$service->id}&date={$date}")
            ->assertOk()
            ->json('slots');
        $this->assertSame([], $slots);
    }
}
