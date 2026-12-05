<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\LoyaltyTransaction;
use App\Models\NotificationLog;
use App\Models\Product;
use App\Models\Review;
use App\Models\Reward;
use App\Models\Service;
use App\Models\User;
use App\Services\NotificationRules;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class NotificationRulesTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private User $reception;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Carbon::setTestNow(Carbon::parse('2026-11-19 09:00:00', config('app.timezone')));
        Barber::query()->update(['work_days' => json_encode([0, 1, 2, 3, 4, 5, 6])]);
        $this->admin = User::where('email', 'admin@creativebarbershop.test')->firstOrFail();
        $this->reception = User::create(['name' => 'Recepción', 'email' => 'recepcion@example.test', 'role' => User::ROLE_RECEPTIONIST, 'password' => 'secret-12345']);
        // Lo que dejó el seeder (citas de ejemplo) no cuenta.
        NotificationLog::query()->delete();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function logs(string $type, ?User $user = null)
    {
        return NotificationLog::where('type', $type)->when($user, fn ($q) => $q->where('user_id', $user->id))->get();
    }

    private function order(string $slug, int $quantity): string
    {
        return $this->postJson('/api/orders', [
            'customer_name' => 'Pedro Pedido',
            'customer_phone' => '4444 9876',
            'items' => [['product_id' => Product::where('slug', $slug)->value('id'), 'quantity' => $quantity]],
        ])->assertCreated()->json('order.code');
    }

    private function book(): Appointment
    {
        $code = $this->bookAppointment([
            'service_id' => Service::where('slug', 'corte-clasico')->value('id'),
            'barber_id' => Barber::where('slug', 'diego-marroquin')->value('id'),
            'date' => Carbon::tomorrow()->toDateString(),
            'start_time' => '10:00',
            'customer_name' => 'Ana Pérez',
            'customer_phone' => '4444 1111',
        ])->assertCreated()->json('appointment.code');

        return Appointment::where('code', $code)->firstOrFail();
    }

    private function setRules(array $rules): void
    {
        $all = NotificationRules::all();
        foreach ($rules as $key => $values) {
            $all[$key] = array_merge($all[$key], $values);
        }
        NotificationRules::save($all);
    }

    public function test_new_order_alerts_the_team_with_its_products(): void
    {
        $code = $this->order('pomada-mate', 2);

        $alerts = $this->logs('staff.order_created');
        // Admin y recepción gestionan pedidos.
        $this->assertEqualsCanonicalizing([$this->admin->id, $this->reception->id], $alerts->pluck('user_id')->all());
        $this->assertStringContainsString($code, $alerts->first()->body);
        $this->assertStringContainsString('2 × Pomada mate 99', $alerts->first()->body);
        $this->assertSame('email', $alerts->first()->channel);
        // El cliente sigue recibiendo su confirmación.
        $this->assertStringContainsString('recibimos tu pedido', $this->logs('order.created')->sole()->body);
    }

    public function test_low_stock_alerts_once_when_crossing_the_reorder_point(): void
    {
        $product = Product::where('slug', 'pomada-mate')->firstOrFail();
        $product->update(['stock' => 6, 'reorder_point' => 3]);

        $this->order('pomada-mate', 2); // 6 → 4: todavía por arriba
        $this->assertCount(0, $this->logs('staff.low_stock'));

        $this->order('pomada-mate', 1); // 4 → 3: cruza el punto de reorden
        $alert = $this->logs('staff.low_stock')->sole();
        // Solo quien gestiona el catálogo (el admin), no recepción.
        $this->assertSame($this->admin->id, $alert->user_id);
        $this->assertStringContainsString('quedan 3 de Pomada mate 99', $alert->body);

        $this->order('pomada-mate', 1); // 3 → 2: ya estaba bajo, no se repite
        $this->assertCount(1, $this->logs('staff.low_stock'));

        $this->order('pomada-mate', 2); // 2 → 0: se agotó, se avisa de nuevo
        $this->assertCount(2, $this->logs('staff.low_stock'));
        $this->assertSame('Sin stock · Pomada mate 99', $this->logs('staff.low_stock')->last()->subject);
    }

    public function test_rules_turn_alerts_off_and_choose_who_gets_them(): void
    {
        $this->setRules(['staff.order_created' => ['user_ids' => [$this->reception->id]]]);
        $this->order('pomada-mate', 1);
        $this->assertSame([$this->reception->id], $this->logs('staff.order_created')->pluck('user_id')->all());

        $this->setRules(['staff.order_created' => ['enabled' => false], 'order.created' => ['enabled' => false]]);
        $this->order('pomada-mate', 1);
        $this->assertCount(1, $this->logs('staff.order_created'));
        $this->assertCount(1, $this->logs('order.created'));
        // Lo demás sigue igual.
        $this->assertTrue(NotificationRules::enabled('staff.low_stock'));
    }

    public function test_customer_bookings_cancellations_and_moves_alert_the_team(): void
    {
        $appointment = $this->book();
        $this->assertCount(2, $this->logs('staff.appointment_created'));
        $this->assertStringContainsString('Ana Pérez', $this->logs('staff.appointment_created', $this->admin)->sole()->body);

        $appointment->update(['start_time' => '11:00:00', 'end_time' => '11:45:00']);
        $moved = $this->logs('staff.appointment_rescheduled', $this->admin)->sole();
        $this->assertStringContainsString('20/11/2026 10:00', $moved->body);
        $this->assertStringContainsString('20/11/2026 11:00', $moved->body);

        $appointment->update(['status' => Appointment::STATUS_CANCELLED]);
        $this->assertCount(1, $this->logs('staff.appointment_cancelled', $this->reception));
    }

    public function test_changes_made_by_the_team_do_not_alert_by_default(): void
    {
        $appointment = $this->book();
        NotificationLog::query()->delete();

        Sanctum::actingAs($this->reception);
        $appointment->update(['status' => Appointment::STATUS_CANCELLED]);
        $this->assertCount(0, $this->logs('staff.appointment_cancelled'));

        // Con «solo lo que hace el cliente» apagado, le llega al resto del equipo (no a quien canceló).
        $this->setRules(['staff.appointment_rescheduled' => ['only_customers' => false]]);
        Sanctum::actingAs($this->reception);
        $other = $this->book();
        NotificationLog::query()->delete();
        Sanctum::actingAs($this->reception);
        $other->update(['start_time' => '12:00:00', 'end_time' => '12:45:00']);
        $this->assertSame([$this->admin->id], $this->logs('staff.appointment_rescheduled')->pluck('user_id')->all());
    }

    public function test_checkin_sends_one_message_with_points_and_the_near_reward(): void
    {
        $client = User::where('email', 'cliente@creativebarbershop.test')->firstOrFail();
        $diego = User::where('email', 'diego@creativebarbershop.test')->firstOrFail();
        $service = Service::where('slug', 'corte-clasico')->firstOrFail();
        LoyaltyTransaction::where('user_id', $client->id)->delete();
        Reward::query()->delete();

        $appointment = Appointment::create([
            'user_id' => $client->id, 'service_id' => $service->id, 'barber_id' => $diego->barber_id,
            'customer_name' => $client->name, 'customer_phone' => '5555 0004', 'date' => Carbon::today()->toDateString(),
            'start_time' => '10:00:00', 'end_time' => '10:45:00', 'price_cents' => $service->price_cents, 'status' => 'confirmed',
        ]);
        $points = app(\App\Services\LoyaltyService::class)->pointsFor((int) $service->price_cents);
        Reward::create(['name' => 'Corte gratis', 'slug' => 'corte-gratis', 'points_cost' => $points + 40, 'is_active' => true]);
        Reward::create(['name' => 'Cera de regalo', 'slug' => 'cera-de-regalo', 'points_cost' => $points, 'is_active' => true]);

        Sanctum::actingAs($diego);
        $this->postJson('/api/barber/checkin', ['code' => $appointment->code, 'payment_method' => 'cash'])->assertOk();

        $log = $this->logs('loyalty.points_earned')->sole();
        $this->assertStringContainsString("Sumaste {$points} puntos y ahora tenés {$points}", $log->body);
        $this->assertStringContainsString('Ya te alcanza para canjear: Cera de regalo', $log->body);
        $this->assertStringContainsString('Te faltan solo 40 puntos para Corte gratis', $log->body);
        // No se manda además el de «cita validada».
        $this->assertCount(0, $this->logs('appointment.checked_in'));
    }

    public function test_near_reward_respects_the_threshold_and_rule_can_be_off(): void
    {
        $this->setRules(['loyalty.points_earned' => ['near_threshold' => 10]]);
        $client = User::where('email', 'cliente@creativebarbershop.test')->firstOrFail();
        $diego = User::where('email', 'diego@creativebarbershop.test')->firstOrFail();
        LoyaltyTransaction::where('user_id', $client->id)->delete();
        Reward::query()->delete();
        Reward::create(['name' => 'Corte gratis', 'slug' => 'corte-gratis', 'points_cost' => 100000, 'is_active' => true]);
        $service = Service::where('slug', 'corte-clasico')->firstOrFail();
        $make = fn (string $time) => Appointment::create([
            'user_id' => $client->id, 'service_id' => $service->id, 'barber_id' => $diego->barber_id,
            'customer_name' => $client->name, 'customer_phone' => '5555 0004', 'date' => Carbon::today()->toDateString(),
            'start_time' => $time, 'end_time' => '23:00:00', 'price_cents' => $service->price_cents, 'status' => 'confirmed',
        ]);

        Sanctum::actingAs($diego);
        $this->postJson('/api/barber/checkin', ['code' => $make('10:00:00')->code, 'payment_method' => 'cash'])->assertOk();
        $this->assertStringNotContainsString('Te faltan', $this->logs('loyalty.points_earned')->sole()->body);

        // Apagado: vuelve el mensaje de «cita validada».
        $this->setRules(['loyalty.points_earned' => ['enabled' => false]]);
        Sanctum::actingAs($diego);
        $this->postJson('/api/barber/checkin', ['code' => $make('12:00:00')->code, 'payment_method' => 'cash'])->assertOk();
        $this->assertCount(1, $this->logs('loyalty.points_earned'));
        $this->assertCount(1, $this->logs('appointment.checked_in'));
    }

    public function test_low_reviews_alert_the_team(): void
    {
        $appointments = Appointment::take(2)->get();
        $review = fn () => Review::create([
            'appointment_id' => ($appointment = $appointments->shift())->id, 'barber_id' => $appointment->barber_id, 'service_id' => $appointment->service_id,
            'token' => Str::random(40), 'customer_name' => 'Marta', 'requested_at' => now(),
        ]);

        $this->postJson('/api/reviews/'.$review()->token, ['rating' => 5, 'comment' => 'Excelente'])->assertOk();
        $this->assertCount(0, $this->logs('staff.review_low'));

        $this->postJson('/api/reviews/'.$review()->token, ['rating' => 1, 'comment' => 'Esperé una hora'])->assertOk();
        $alert = $this->logs('staff.review_low')->sole();
        $this->assertSame($this->admin->id, $alert->user_id);
        $this->assertStringContainsString('1/5 de Marta', $alert->body);
        $this->assertStringContainsString('Esperé una hora', $alert->body);
    }

    public function test_whatsapp_disconnection_emails_the_admin_once(): void
    {
        config(['services.whatsapp.service_url' => 'http://whatsapp:3000', 'services.whatsapp.token' => 'secreto']);
        $this->admin->update(['phone' => '5555 0001']);
        $headers = ['X-Whatsapp-Token' => 'secreto'];

        $this->postJson('/api/whatsapp/events', ['type' => 'status', 'status' => 'disconnected'], $headers)->assertOk();
        $this->postJson('/api/whatsapp/events', ['type' => 'status', 'status' => 'disconnected'], $headers)->assertOk();

        $alert = $this->logs('staff.whatsapp_disconnected')->sole();
        $this->assertSame('email', $alert->channel);
        $this->assertSame($this->admin->email, $alert->recipient);
    }

    public function test_rules_api_validates_and_is_admin_only(): void
    {
        Sanctum::actingAs($this->reception);
        $this->getJson('/api/admin/notification-rules')->assertForbidden();

        Sanctum::actingAs($this->admin);
        $rules = collect($this->getJson('/api/admin/notification-rules')->assertOk()->json('data.rules'))->keyBy('key');
        $this->assertSame('orders.manage', $rules['staff.order_created']['permission']);
        $this->assertSame(100, $rules['loyalty.points_earned']['near_threshold']);
        $this->assertTrue($rules['barber.appointment_created']['enabled']);

        $client = User::where('email', 'cliente@creativebarbershop.test')->firstOrFail();
        $this->putJson('/api/admin/notification-rules', ['rules' => ['staff.order_created' => ['user_ids' => [$client->id]]]])
            ->assertStatus(422)->assertJsonValidationErrors('rules.staff.order_created.user_ids');
        $this->putJson('/api/admin/notification-rules', ['rules' => ['loyalty.points_earned' => ['near_threshold' => 0]]])
            ->assertStatus(422);

        $this->putJson('/api/admin/notification-rules', ['rules' => ['barber.appointment_created' => ['enabled' => false, 'near_threshold' => 5]]])
            ->assertOk()->assertJsonPath('data.rules.'.$rules->keys()->search('barber.appointment_created').'.enabled', false);
        // Las opciones que no corresponden a la regla se ignoran.
        $this->assertArrayNotHasKey('near_threshold', NotificationRules::rule('barber.appointment_created'));
    }
}
