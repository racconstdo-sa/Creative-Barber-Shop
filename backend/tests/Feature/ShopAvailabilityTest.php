<?php

namespace Tests\Feature;

use App\Models\Product;
use App\Models\Setting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ShopAvailabilityTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
    }

    private function actingAsAdmin(): void
    {
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
    }

    private function order(Product $product): \Illuminate\Testing\TestResponse
    {
        return $this->postJson('/api/orders', [
            'customer_name' => 'Cliente',
            'customer_phone' => '5555 1234',
            'items' => [['product_id' => $product->id, 'quantity' => 1]],
        ]);
    }

    public function test_admin_sees_availability_of_each_product(): void
    {
        $this->actingAsAdmin();
        $available = Product::where('slug', 'pomada-mate')->firstOrFail();
        $soldOut = Product::where('slug', 'gorra-creative')->firstOrFail();
        $soldOut->update(['stock' => 0]);
        $hidden = Product::where('id', '!=', $available->id)->where('id', '!=', $soldOut->id)->firstOrFail();
        $hidden->update(['is_active' => false]);

        $rows = collect($this->getJson('/api/admin/products')->assertOk()->json('data'))->keyBy('id');

        $this->assertSame('available', $rows[$available->id]['availability']);
        $this->assertSame('sold_out', $rows[$soldOut->id]['availability']);
        $this->assertSame('hidden', $rows[$hidden->id]['availability']);
    }

    public function test_sold_out_products_stay_visible_but_hidden_ones_do_not(): void
    {
        $soldOut = Product::where('slug', 'gorra-creative')->firstOrFail();
        $soldOut->update(['stock' => 0]);
        $hidden = Product::where('slug', 'pomada-mate')->firstOrFail();
        $hidden->update(['is_active' => false]);

        $ids = collect($this->getJson('/api/products')->assertOk()->json('data'))->pluck('id');

        $this->assertTrue($ids->contains($soldOut->id));
        $this->assertFalse($ids->contains($hidden->id));
    }

    public function test_archive_is_separate_from_hide_and_can_be_restored(): void
    {
        $this->actingAsAdmin();
        $product = Product::where('slug', 'pomada-mate')->firstOrFail();

        $this->deleteJson("/api/admin/products/{$product->id}")->assertOk();
        $this->assertSame('archived', $product->fresh()->availability());

        // Un archivado no se puede publicar directo.
        $this->putJson("/api/admin/products/{$product->id}", [
            'name' => $product->name,
            'price_cents' => $product->price_cents,
            'category' => $product->category,
            'stock' => 5,
            'is_active' => true,
        ])->assertStatus(422);

        $this->postJson("/api/admin/products/{$product->id}/restore")->assertOk();
        $this->assertSame('hidden', $product->fresh()->availability());
    }

    public function test_global_switch_turns_off_the_whole_shop(): void
    {
        $this->actingAsAdmin();
        $product = Product::where('slug', 'pomada-mate')->firstOrFail();

        $this->putJson('/api/admin/shop', ['enabled' => false])->assertOk()->assertJsonPath('shop.enabled', false);

        $this->getJson('/api/products')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/settings')->assertJsonPath('policies.shop_enabled', false)->assertJsonPath('policies.shop_available', false);
        $this->order($product)->assertStatus(422)->assertJsonValidationErrors('items');

        $this->putJson('/api/admin/shop', ['enabled' => true])->assertOk();
        $this->getJson('/api/settings')->assertJsonPath('policies.shop_available', true);
        $this->order($product)->assertCreated();
    }

    public function test_shop_is_not_available_without_visible_products(): void
    {
        Product::query()->update(['is_active' => false]);

        $this->assertTrue(Setting::shopEnabled());
        $this->getJson('/api/settings')->assertJsonPath('policies.shop_available', false);
    }

    public function test_switch_is_kept_when_brand_settings_are_saved(): void
    {
        Setting::setShopEnabled(false);
        Setting::saveSite(Setting::site());

        $this->assertFalse(Setting::shopEnabled());
    }
}
