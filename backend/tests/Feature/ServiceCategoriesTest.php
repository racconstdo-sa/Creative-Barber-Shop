<?php

namespace Tests\Feature;

use App\Models\Service;
use App\Models\ServiceCategory;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ServiceCategoriesTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
    }

    public function test_admin_creates_category_and_assigns_a_service(): void
    {
        $categoryId = $this->postJson('/api/admin/service-categories', [
            'name' => 'Tratamientos',
            'description' => 'Cuidado del cuero cabelludo.',
        ])->assertCreated()->assertJsonPath('data.slug', 'tratamientos')->json('data.id');

        $this->postJson('/api/admin/services', [
            'name' => 'Masaje capilar',
            'duration_min' => 30,
            'price_cents' => 9000,
            'service_category_id' => $categoryId,
        ])->assertCreated()->assertJsonPath('data.category.name', 'Tratamientos');

        $this->getJson('/api/services')
            ->assertOk()
            ->assertJsonFragment(['name' => 'Tratamientos', 'description' => 'Cuidado del cuero cabelludo.']);
    }

    public function test_service_can_have_no_category(): void
    {
        $this->postJson('/api/admin/services', [
            'name' => 'Consulta de estilo',
            'duration_min' => 15,
            'price_cents' => 0,
        ])->assertCreated()->assertJsonPath('data.category', null);
    }

    public function test_category_with_services_cannot_be_deleted(): void
    {
        $corte = ServiceCategory::where('slug', 'corte')->firstOrFail();
        $this->deleteJson("/api/admin/service-categories/{$corte->id}")->assertStatus(422);

        Service::where('service_category_id', $corte->id)->update(['service_category_id' => null]);
        $this->deleteJson("/api/admin/service-categories/{$corte->id}")->assertOk();
        $this->assertDatabaseMissing('service_categories', ['id' => $corte->id]);
    }

    public function test_hidden_categories_are_not_public(): void
    {
        $barba = ServiceCategory::where('slug', 'barba')->firstOrFail();
        $this->putJson("/api/admin/service-categories/{$barba->id}", ['name' => 'Barba', 'is_active' => false])->assertOk();

        $names = collect($this->getJson('/api/services')->json('categories'))->pluck('name');
        $this->assertNotContains('Barba', $names);
    }

    public function test_receptionist_without_catalog_permission_cannot_manage_categories(): void
    {
        Sanctum::actingAs(User::create([
            'name' => 'Recepción', 'email' => 'r@example.com', 'password' => 'CreativeBarber2026!', 'role' => User::ROLE_RECEPTIONIST,
        ]));

        $this->postJson('/api/admin/service-categories', ['name' => 'X'])->assertForbidden();
    }

    public function test_service_with_past_appointments_is_hidden_not_deleted(): void
    {
        $service = Service::where('slug', 'corte-clasico')->firstOrFail();
        $this->assertTrue($service->appointments()->exists(), 'El seeder de demo crea citas para este servicio.');
        $appointments = $service->appointments()->count();

        $this->deleteJson("/api/admin/services/{$service->id}")->assertOk();

        $this->assertFalse($service->fresh()->is_active);
        $this->assertSame($appointments, $service->appointments()->count());

        $unused = Service::where('slug', 'fade-degradado')->first() ?? Service::doesntHave('appointments')->firstOrFail();
        $this->deleteJson("/api/admin/services/{$unused->id}")->assertOk();
        $this->assertDatabaseMissing('services', ['id' => $unused->id]);
    }
}
