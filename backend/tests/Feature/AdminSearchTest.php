<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Product;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminSearchTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
    }

    private function asAdmin(): void
    {
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
    }

    private function client(string $name, string $email, string $phone): User
    {
        return User::create(['name' => $name, 'email' => $email, 'phone' => $phone, 'role' => User::ROLE_CLIENT, 'password' => 'secret-12345']);
    }

    /** @return array<string, array> grupos por tipo */
    private function search(string $q): array
    {
        $groups = $this->getJson('/api/admin/search?q='.urlencode($q))->assertOk()->json('groups');

        return collect($groups)->keyBy('type')->all();
    }

    public function test_finds_clients_by_name_email_and_phone_digits(): void
    {
        $this->asAdmin();
        $marta = $this->client('Marta Quiñónez', 'marta.q@example.test', '5555 0123');

        foreach (['Quiñónez', 'marta.q@', '55550123', '5555 0123', '+502 5555'] as $q) {
            $groups = $this->search($q);
            $this->assertArrayHasKey('clients', $groups, "No encontró al cliente con «{$q}»");
            $this->assertContains($marta->id, array_column($groups['clients']['items'], 'id'), "Marta no está entre los resultados de «{$q}»");
            $this->assertSame('clients', $groups['clients']['tab']);
        }
    }

    public function test_finds_orders_and_appointments_by_code(): void
    {
        $this->asAdmin();
        $code = $this->postJson('/api/orders', [
            'customer_name' => 'Pedro Buscable',
            'customer_phone' => '4444 9876',
            'items' => [['product_id' => Product::where('slug', 'pomada-mate')->value('id'), 'quantity' => 1]],
        ])->assertCreated()->json('order.code');

        $groups = $this->search($code);
        $this->assertSame($code, $groups['orders']['items'][0]['code']);
        $this->assertSame('pending', $groups['orders']['items'][0]['badge']);

        // Por nombre del cliente también aparece.
        $this->assertSame($code, $this->search('Pedro Busc')['orders']['items'][0]['code']);

        $appointment = Appointment::firstOrFail();
        $groups = $this->search($appointment->code);
        $this->assertSame($appointment->id, $groups['appointments']['items'][0]['id']);
        $this->assertStringContainsString($appointment->code, $groups['appointments']['items'][0]['subtitle']);
    }

    public function test_finds_products_by_sku_and_services_by_name(): void
    {
        $this->asAdmin();
        $pomada = Product::where('slug', 'pomada-mate')->firstOrFail();
        $pomada->update(['sku' => 'POM-XYZ-77']);

        $this->assertSame($pomada->id, $this->search('xyz-77')['products']['items'][0]['id']);
        $this->assertSame('shop', $this->search('xyz-77')['products']['tab']);

        $services = $this->search('Corte clásico')['services']['items'];
        $this->assertSame('Corte clásico', $services[0]['title']);
    }

    public function test_each_group_respects_permissions(): void
    {
        $this->client('Ana Permisos', 'ana.permisos@example.test', '5555 4321');
        Product::where('slug', 'pomada-mate')->update(['name' => 'Ana pomada']);

        $receptionist = User::create(['name' => 'Recepción', 'email' => 'recepcion@example.test', 'role' => User::ROLE_RECEPTIONIST, 'password' => 'secret-12345']);
        Sanctum::actingAs($receptionist);

        $groups = $this->search('Ana');
        $this->assertArrayHasKey('clients', $groups);
        // Recepción no gestiona catálogo ni usuarios.
        $this->assertArrayNotHasKey('products', $groups);
        $this->assertArrayNotHasKey('services', $groups);
        $this->assertArrayNotHasKey('users', $groups);

        // Un cliente no puede usar el buscador del admin.
        Sanctum::actingAs(User::where('email', 'ana.permisos@example.test')->firstOrFail());
        $this->getJson('/api/admin/search?q=Ana')->assertForbidden();
    }

    public function test_limits_results_and_flags_more(): void
    {
        $this->asAdmin();
        foreach (range(1, 7) as $i) {
            $this->client("Repetido {$i}", "repetido{$i}@example.test", '5555 10'.str_pad((string) $i, 2, '0', STR_PAD_LEFT));
        }

        $clients = $this->search('Repetido')['clients'];
        $this->assertCount(5, $clients['items']);
        $this->assertTrue($clients['has_more']);
    }

    public function test_validates_query_and_ignores_wildcards(): void
    {
        $this->asAdmin();
        $this->getJson('/api/admin/search?q=a')->assertStatus(422);
        $this->getJson('/api/admin/search')->assertStatus(422);

        // "%%" no debe devolver todo.
        $this->getJson('/api/admin/search?q='.urlencode('%%'))->assertOk()->assertJsonPath('groups', []);
        $this->assertSame([], $this->search('zzz-no-existe-zzz'));
    }

    public function test_requires_authentication(): void
    {
        $this->getJson('/api/admin/search?q=ana')->assertUnauthorized();
    }
}
