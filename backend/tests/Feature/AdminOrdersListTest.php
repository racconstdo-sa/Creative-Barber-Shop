<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminOrdersListTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
    }

    private function makeOrders(int $count, string $status = 'pending', array $extra = []): void
    {
        for ($i = 1; $i <= $count; $i++) {
            Order::create($extra + [
                'code' => 'T' . $status[0] . str_pad((string) $i, 5, '0', STR_PAD_LEFT),
                'customer_name' => "Cliente {$i}",
                'customer_phone' => '5555 ' . str_pad((string) $i, 4, '0', STR_PAD_LEFT),
                'total_cents' => 1000,
                'subtotal_cents' => 1000,
                'status' => $status,
            ]);
        }
    }

    public function test_lists_by_pages_without_repeating_orders(): void
    {
        // Todos con la misma fecha: el orden tiene que ser estable igual.
        $this->makeOrders(45);

        $first = $this->getJson('/api/admin/orders?per_page=20')->assertOk()
            ->assertJsonPath('meta.current_page', 1)
            ->assertJsonPath('meta.last_page', 3)
            ->assertJsonPath('meta.total', 45)
            ->assertJsonCount(20, 'data');

        $codes = collect($first->json('data'))->pluck('code');
        foreach ([2, 3] as $page) {
            $codes = $codes->merge(collect($this->getJson("/api/admin/orders?per_page=20&page={$page}")->json('data'))->pluck('code'));
        }

        $this->assertCount(45, $codes);
        $this->assertCount(45, $codes->unique());
    }

    public function test_summary_counts_every_status_whatever_the_filter(): void
    {
        $this->makeOrders(3, 'pending');
        $this->makeOrders(2, 'ready');

        $this->getJson('/api/admin/orders?status=ready')->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('summary.pending', 3)
            ->assertJsonPath('summary.ready', 2);
    }

    public function test_searches_by_code_name_and_phone_digits(): void
    {
        $this->makeOrders(12);
        Order::create(['code' => 'CB-P-ZZ9', 'customer_name' => 'María Juárez', 'customer_phone' => '+502 4321-8765', 'customer_email' => 'maria@ejemplo.com', 'total_cents' => 500, 'subtotal_cents' => 500, 'status' => 'ready']);

        foreach (['ZZ9', 'juárez', 'maria@', '43218765', '8765'] as $q) {
            $this->getJson('/api/admin/orders?q=' . urlencode($q))->assertOk()
                ->assertJsonCount(1, 'data')
                ->assertJsonPath('data.0.code', 'CB-P-ZZ9');
        }

        // Menos de 4 dígitos no busca por teléfono (si no, "55" traería todo).
        $this->getJson('/api/admin/orders?q=87')->assertOk()->assertJsonCount(0, 'data');
    }
}
