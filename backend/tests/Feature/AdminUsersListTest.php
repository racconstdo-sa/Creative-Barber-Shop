<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminUsersListTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
    }

    private function makeClients(int $count, string $prefix = 'Cliente'): void
    {
        for ($i = 1; $i <= $count; $i++) {
            User::create(['name' => "{$prefix} {$i}", 'email' => strtolower($prefix) . "{$i}@lista.test", 'password' => 'secreto-largo', 'role' => User::ROLE_CLIENT]);
        }
    }

    public function test_lists_by_pages_without_repeating_users(): void
    {
        $this->makeClients(40, 'Igual'); // mismo nombre base: el id desempata
        $total = User::count();

        $first = $this->getJson('/api/admin/users?per_page=25')->assertOk()
            ->assertJsonPath('meta.total', $total)
            ->assertJsonPath('meta.last_page', (int) ceil($total / 25))
            ->assertJsonCount(25, 'data');

        $ids = collect($first->json('data'))->pluck('id');
        for ($page = 2; $page <= (int) ceil($total / 25); $page++) {
            $ids = $ids->merge(collect($this->getJson("/api/admin/users?per_page=25&page={$page}")->json('data'))->pluck('id'));
        }

        $this->assertCount($total, $ids->unique());
    }

    public function test_staff_filter_and_counts_by_role_follow_the_search(): void
    {
        $this->makeClients(5);
        $staff = User::where('role', '!=', User::ROLE_CLIENT)->count();

        $this->getJson('/api/admin/users?role=staff')->assertOk()
            ->assertJsonPath('meta.total', $staff)
            ->assertJsonPath('summary.staff', $staff)
            ->assertJsonPath('summary.client', User::where('role', User::ROLE_CLIENT)->count());

        $this->assertTrue(collect($this->getJson('/api/admin/users?role=staff')->json('data'))->every(fn ($u) => $u['role'] !== 'client'));

        // Con búsqueda, las cantidades son de lo encontrado.
        $this->getJson('/api/admin/users?q=lista.test')->assertOk()
            ->assertJsonPath('summary.all', 5)
            ->assertJsonPath('summary.client', 5)
            ->assertJsonPath('summary.staff', 0);
    }

    public function test_search_treats_percent_and_underscore_as_text(): void
    {
        $this->makeClients(3);
        $this->getJson('/api/admin/users?q=' . urlencode('%'))->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/admin/users?q=' . urlencode('_'))->assertOk()->assertJsonCount(0, 'data');
    }
}
