<?php

namespace Tests\Feature;

use App\Jobs\SendNotification;
use App\Models\Barber;
use App\Models\Coupon;
use App\Models\Order;
use App\Models\Product;
use App\Models\Service;
use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AccountAndShopTest extends TestCase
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

    // Recuperar contraseña

    public function test_forgot_password_sends_link_to_the_spa(): void
    {
        Notification::fake();
        config(['app.frontend_url' => 'https://creativebarbershop.test']);
        $client = User::where('email', 'cliente@creativebarbershop.test')->firstOrFail();

        $this->postJson('/api/auth/forgot-password', ['email' => $client->email])->assertOk();

        Notification::assertSentTo($client, ResetPassword::class, function (ResetPassword $notification) use ($client) {
            $mail = $notification->toMail($client);

            return str_starts_with($mail->actionUrl, 'https://creativebarbershop.test/restablecer?token=')
                && str_contains($mail->actionUrl, 'email='.urlencode($client->email));
        });
    }

    public function test_forgot_password_does_not_reveal_unknown_emails(): void
    {
        Notification::fake();

        $known = $this->postJson('/api/auth/forgot-password', ['email' => 'cliente@creativebarbershop.test'])->assertOk();
        $unknown = $this->postJson('/api/auth/forgot-password', ['email' => 'nadie@creativebarbershop.test'])->assertOk();

        $this->assertSame($known->json('message'), $unknown->json('message'));
    }

    public function test_reset_password_changes_password_and_revokes_tokens(): void
    {
        Notification::fake();
        $client = User::where('email', 'cliente@creativebarbershop.test')->firstOrFail();
        $client->createToken('web');

        $this->postJson('/api/auth/forgot-password', ['email' => $client->email])->assertOk();

        $token = null;
        Notification::assertSentTo($client, ResetPassword::class, function (ResetPassword $notification) use (&$token) {
            $token = $notification->token;

            return true;
        });

        $this->postJson('/api/auth/reset-password', [
            'token' => $token,
            'email' => $client->email,
            'password' => 'NuevaClave2026!',
            'password_confirmation' => 'NuevaClave2026!',
        ])->assertOk();

        $client->refresh();
        $this->assertTrue(Hash::check('NuevaClave2026!', $client->password));
        $this->assertSame(0, $client->tokens()->count());

        $this->postJson('/api/auth/login', ['email' => $client->email, 'password' => 'NuevaClave2026!'])->assertOk();

        // El token ya se usó: no sirve una segunda vez.
        $this->postJson('/api/auth/reset-password', [
            'token' => $token,
            'email' => $client->email,
            'password' => 'OtraClave2026!',
            'password_confirmation' => 'OtraClave2026!',
        ])->assertStatus(422);
    }

    // Login con Google

    public function test_google_login_creates_client_account(): void
    {
        config(['services.google.client_id' => 'cn-client-id']);
        Http::fake(['oauth2.googleapis.com/*' => Http::response([
            'aud' => 'cn-client-id',
            'sub' => 'google-123',
            'email' => 'Nuevo@Example.com',
            'email_verified' => 'true',
            'name' => 'Nuevo Cliente',
        ])]);

        $this->postJson('/api/auth/google', ['credential' => 'id-token'])
            ->assertOk()
            ->assertJsonPath('user.email', 'nuevo@example.com')
            ->assertJsonPath('user.role', 'client');

        $this->assertDatabaseHas('users', ['email' => 'nuevo@example.com', 'google_id' => 'google-123']);
    }

    public function test_google_login_rejects_token_for_another_client_id(): void
    {
        config(['services.google.client_id' => 'cn-client-id']);
        Http::fake(['oauth2.googleapis.com/*' => Http::response([
            'aud' => 'otra-app',
            'sub' => 'google-999',
            'email' => 'intruso@example.com',
            'email_verified' => 'true',
        ])]);

        $this->postJson('/api/auth/google', ['credential' => 'id-token'])->assertStatus(422);
        $this->assertDatabaseMissing('users', ['email' => 'intruso@example.com']);
    }

    // Tienda: cupones e inventario

    public function test_order_with_coupon_applies_discount_and_cancel_returns_the_use(): void
    {
        $client = User::where('email', 'cliente@creativebarbershop.test')->firstOrFail();
        $product = Product::where('slug', 'pomada-mate')->firstOrFail();
        $coupon = Coupon::create([
            'code' => 'UNAVEZ',
            'name' => 'Un solo uso',
            'type' => 'percent',
            'value' => 20,
            'max_uses' => 1,
            'is_active' => true,
        ]);

        Sanctum::actingAs($client);

        $order = $this->postJson('/api/orders', [
            'customer_name' => $client->name,
            'customer_phone' => '5555 1234',
            'coupon_code' => 'unavez',
            'items' => [['product_id' => $product->id, 'quantity' => 2]],
        ])->assertCreated();

        $subtotal = $product->price_cents * 2;
        $discount = (int) floor($subtotal * 0.2);
        $this->assertDatabaseHas('orders', [
            'code' => $order->json('order.code'),
            'coupon_id' => $coupon->id,
            'subtotal_cents' => $subtotal,
            'discount_cents' => $discount,
            'total_cents' => $subtotal - $discount,
        ]);
        $this->assertSame(1, $coupon->fresh()->used_count);

        // Agotado: un segundo pedido no puede usarlo.
        $this->postJson('/api/orders', [
            'customer_name' => $client->name,
            'customer_phone' => '5555 1234',
            'coupon_code' => 'UNAVEZ',
            'items' => [['product_id' => $product->id, 'quantity' => 1]],
        ])->assertStatus(422)->assertJsonValidationErrors('coupon_code');

        $this->deleteJson('/api/account/orders/'.$order->json('order.code'))->assertOk();
        $this->assertSame(0, $coupon->fresh()->used_count);
    }

    public function test_order_records_inventory_movements_both_ways(): void
    {
        $client = User::where('email', 'cliente@creativebarbershop.test')->firstOrFail();
        $product = Product::where('slug', 'gorra-creative')->firstOrFail();
        $initial = $product->stock;

        Sanctum::actingAs($client);

        $code = $this->postJson('/api/orders', [
            'customer_name' => $client->name,
            'customer_phone' => '5555 1234',
            'items' => [['product_id' => $product->id, 'quantity' => 3]],
        ])->assertCreated()->json('order.code');
        $order = Order::where('code', $code)->firstOrFail();

        $this->assertDatabaseHas('inventory_movements', [
            'product_id' => $product->id,
            'type' => 'order.created',
            'quantity' => -3,
            'stock_before' => $initial,
            'stock_after' => $initial - 3,
            'reference_id' => $order->id,
        ]);

        $this->deleteJson("/api/account/orders/{$code}")->assertOk();

        $this->assertDatabaseHas('inventory_movements', [
            'product_id' => $product->id,
            'type' => 'order.cancelled',
            'quantity' => 3,
            'stock_after' => $initial,
            'reference_id' => $order->id,
        ]);
    }

    public function test_order_cannot_exceed_stock(): void
    {
        $product = Product::where('slug', 'gorra-creative')->firstOrFail();
        $product->update(['stock' => 1]);

        $this->postJson('/api/orders', [
            'customer_name' => 'Invitado',
            'customer_phone' => '5555 0000',
            'items' => [['product_id' => $product->id, 'quantity' => 2]],
        ])->assertStatus(422);

        $this->assertSame(1, $product->fresh()->stock);
    }

    // Cola y permisos

    public function test_customer_notifications_are_queued_instead_of_sent_inline(): void
    {
        Queue::fake();

        $service = Service::where('slug', 'corte-clasico')->firstOrFail();
        $barber = Barber::where('slug', 'diego-marroquin')->firstOrFail();
        $barber->update(['work_days' => [0, 1, 2, 3, 4, 5, 6]]);

        $this->bookAppointment([
            'service_id' => $service->id,
            'barber_id' => $barber->id,
            'date' => Carbon::tomorrow()->toDateString(),
            'start_time' => '10:00',
            'customer_name' => 'Ana Pérez',
            'customer_phone' => '5555 1234',
        ])->assertCreated();

        // Uno para el cliente, otro para el barbero (su cuenta está vinculada) y otro para el admin.
        Queue::assertPushed(SendNotification::class, 3);
        $this->assertDatabaseHas('notification_logs', ['type' => 'appointment.created', 'status' => 'logged']);
        $this->assertDatabaseHas('notification_logs', ['type' => 'barber.appointment_created', 'status' => 'logged']);
        $this->assertDatabaseHas('notification_logs', ['type' => 'staff.appointment_created', 'status' => 'logged']);
    }

    public function test_user_can_be_saved_after_permissions_are_resolved(): void
    {
        $admin = User::where('email', 'admin@creativebarbershop.test')->firstOrFail();
        $this->assertTrue($admin->hasPermission('users.manage'));

        $admin->name = 'Admin Renombrado';
        $admin->save();

        $this->assertDatabaseHas('users', ['id' => $admin->id, 'name' => 'Admin Renombrado']);
        $this->assertArrayNotHasKey('_resolved_permissions', $admin->toArray());
    }

    public function test_receptionist_cannot_manage_settings_or_users(): void
    {
        $receptionist = User::create([
            'name' => 'Recepción',
            'email' => 'recepcion@creativebarbershop.test',
            'password' => 'secret-pass',
            'role' => User::ROLE_RECEPTIONIST,
        ]);
        Sanctum::actingAs($receptionist);

        $this->getJson('/api/admin/dashboard')->assertOk();
        $this->getJson('/api/admin/settings')->assertForbidden();
        $this->getJson('/api/admin/users')->assertForbidden();
        $this->getJson('/api/admin/coupons')->assertForbidden();
    }
}
