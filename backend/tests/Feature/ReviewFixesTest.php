<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\InventoryMovement;
use App\Models\Product;
use App\Models\Service;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ReviewFixesTest extends TestCase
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

    // Reprogramar desde el admin calculaba la hora de fin con un método inexistente (500).

    public function test_admin_can_reschedule_an_appointment(): void
    {
        $service = Service::where('slug', 'corte-clasico')->firstOrFail();
        $barber = Barber::where('slug', 'diego-marroquin')->firstOrFail();
        $barber->update(['work_days' => [0, 1, 2, 3, 4, 5, 6]]);

        $code = $this->postJson('/api/appointments', [
            'service_id' => $service->id,
            'barber_id' => $barber->id,
            'date' => Carbon::tomorrow()->toDateString(),
            'start_time' => '10:00',
            'customer_name' => 'Ana Pérez',
            'customer_phone' => '5555 1234',
        ])->assertCreated()->json('appointment.code');

        $appointment = Appointment::where('code', $code)->firstOrFail();

        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());

        $expectedEnd = Carbon::createFromFormat('H:i', '11:00')->addMinutes($service->duration_min)->format('H:i');

        $this->patchJson("/api/admin/appointments/{$appointment->id}", ['start_time' => '11:00'])
            ->assertOk()
            ->assertJsonPath('appointment.start_time', '11:00')
            ->assertJsonPath('appointment.end_time', $expectedEnd);
    }

    // El rol admin nunca se podía guardar porque '*' no pasaba la validación.

    public function test_admin_role_permissions_can_be_saved_with_wildcard(): void
    {
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());

        $this->putJson('/api/admin/permissions/roles', ['role' => 'admin', 'permissions' => ['*']])
            ->assertOk();

        $this->putJson('/api/admin/permissions/roles', ['role' => 'admin', 'permissions' => ['dashboard.view']])
            ->assertStatus(422);
    }

    // Un rol sin permisos volvía a los permisos por defecto de config/permissions.php.

    public function test_role_with_all_permissions_removed_stays_empty(): void
    {
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());

        $this->putJson('/api/admin/permissions/roles', ['role' => 'barber', 'permissions' => []])
            ->assertOk();

        $barber = User::where('email', 'diego@creativebarbershop.test')->firstOrFail();
        $this->assertSame([], $barber->permissions());

        Sanctum::actingAs($barber);
        $this->getJson('/api/barber/agenda')->assertForbidden();
    }

    // Quien registraba un correo ajeno sin verificarlo seguía entrando después de que
    // el dueño real iniciara sesión con Google.

    public function test_google_login_revokes_password_of_unverified_account(): void
    {
        $squatter = User::create([
            'name' => 'Intruso',
            'email' => 'victima@example.com',
            'password' => 'ClaveDelIntruso1!',
            'role' => User::ROLE_CLIENT,
        ]);
        $squatter->createToken('web');

        config(['services.google.client_id' => 'cn-client-id']);
        Http::fake(['oauth2.googleapis.com/*' => Http::response([
            'aud' => 'cn-client-id', 'sub' => 'g-victima', 'email' => 'victima@example.com',
            'email_verified' => 'true', 'name' => 'Víctima',
        ])]);

        $this->postJson('/api/auth/google', ['credential' => 'x'])->assertOk();

        $squatter->refresh();
        $this->assertFalse(Hash::check('ClaveDelIntruso1!', $squatter->password));
        $this->assertSame(1, $squatter->tokens()->count(), 'Solo queda el token nuevo de Google.');

        $this->postJson('/api/auth/login', ['email' => 'victima@example.com', 'password' => 'ClaveDelIntruso1!'])
            ->assertStatus(422);
    }

    public function test_google_login_keeps_password_of_verified_account(): void
    {
        $client = User::where('email', 'cliente@creativebarbershop.test')->firstOrFail();
        $this->assertTrue($client->hasVerifiedEmail());

        config(['services.google.client_id' => 'cn-client-id']);
        Http::fake(['oauth2.googleapis.com/*' => Http::response([
            'aud' => 'cn-client-id', 'sub' => 'g-cliente', 'email' => 'cliente@creativebarbershop.test',
            'email_verified' => 'true', 'name' => 'Cliente',
        ])]);

        $this->postJson('/api/auth/google', ['credential' => 'x'])->assertOk();

        $this->postJson('/api/auth/login', ['email' => 'cliente@creativebarbershop.test', 'password' => 'CreativeBarber2026!'])
            ->assertOk();
    }

    // Recepción con users.manage no puede darse acceso total ni tocar a un admin.

    public function test_non_admin_with_users_manage_cannot_escalate(): void
    {
        $receptionist = User::create([
            'name' => 'Recepción', 'email' => 'recepcion@example.com',
            'password' => 'CreativeBarber2026!', 'role' => User::ROLE_RECEPTIONIST,
        ]);
        $receptionist->permissionOverrides()->create(['permission' => 'users.manage', 'allowed' => true]);
        $admin = User::where('email', 'admin@creativebarbershop.test')->firstOrFail();
        $barber = User::where('email', 'diego@creativebarbershop.test')->firstOrFail();

        Sanctum::actingAs($receptionist->fresh());

        $this->putJson("/api/admin/users/{$receptionist->id}", ['role' => 'admin'])->assertForbidden();
        $this->putJson("/api/admin/users/{$barber->id}", ['role' => 'admin'])->assertForbidden();
        $this->putJson("/api/admin/users/{$admin->id}", ['role' => 'client'])->assertForbidden();
        $this->putJson("/api/admin/users/{$admin->id}/overrides", ['overrides' => []])->assertForbidden();
        $this->putJson("/api/admin/users/{$receptionist->id}/overrides", ['overrides' => [['permission' => 'settings.manage', 'allowed' => true]]])->assertForbidden();
        $this->putJson('/api/admin/permissions/roles', ['role' => 'receptionist', 'permissions' => ['users.manage', 'settings.manage']])->assertForbidden();
        $this->putJson('/api/admin/permissions/roles', ['role' => 'barber', 'permissions' => ['*']])->assertForbidden();

        // Lo que sí puede: cambiar roles que no son admin.
        $this->putJson("/api/admin/users/{$barber->id}", ['role' => 'receptionist'])->assertOk();

        $this->assertSame(User::ROLE_RECEPTIONIST, $receptionist->fresh()->role);
        $this->assertSame(User::ROLE_ADMIN, $admin->fresh()->role);
    }

    // Una cuenta de barbero sin barbero asignado veía la agenda de todo el equipo.

    public function test_barber_account_without_barber_sees_no_agenda(): void
    {
        $this->test_admin_can_reschedule_an_appointment();

        $orphan = User::create([
            'name' => 'Sin silla', 'email' => 'sinsilla@example.com',
            'password' => 'CreativeBarber2026!', 'role' => User::ROLE_BARBER,
        ]);
        Sanctum::actingAs($orphan);

        $this->getJson('/api/barber/agenda?date='.Carbon::tomorrow()->toDateString())
            ->assertOk()
            ->assertJsonCount(0, 'appointments');

        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
        $this->getJson('/api/barber/agenda?date='.Carbon::tomorrow()->toDateString())
            ->assertOk()
            ->assertJsonCount(1, 'appointments');
    }

    // Los movimientos de inventario de un pedido se buscaban después y se podían cruzar.

    public function test_order_inventory_movements_reference_their_order(): void
    {
        $product = Product::where('slug', 'pomada-mate')->firstOrFail();
        $stock = (int) $product->stock;

        $first = $this->postJson('/api/orders', [
            'customer_name' => 'Ana', 'customer_phone' => '5555 1234',
            'items' => [['product_id' => $product->id, 'quantity' => 1]],
        ])->assertCreated()->json('order.code');
        $second = $this->postJson('/api/orders', [
            'customer_name' => 'Luis', 'customer_phone' => '4444 0000',
            'items' => [['product_id' => $product->id, 'quantity' => 2]],
        ])->assertCreated()->json('order.code');

        $firstId = \App\Models\Order::where('code', $first)->value('id');
        $secondId = \App\Models\Order::where('code', $second)->value('id');

        $m1 = InventoryMovement::where('reference_id', $firstId)->sole();
        $m2 = InventoryMovement::where('reference_id', $secondId)->sole();

        $this->assertSame([-1, $stock, $stock - 1], [(int) $m1->quantity, (int) $m1->stock_before, (int) $m1->stock_after]);
        $this->assertSame([-2, $stock - 1, $stock - 3], [(int) $m2->quantity, (int) $m2->stock_before, (int) $m2->stock_after]);
        $this->assertSame(0, InventoryMovement::where('type', 'order.created')->whereNull('reference_id')->count());
    }
}
