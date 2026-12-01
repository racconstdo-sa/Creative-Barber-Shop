<?php

namespace Tests\Feature;

use App\Models\Setting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class HomeSettingsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
    }

    public function test_public_settings_include_home_content(): void
    {
        $this->getJson('/api/settings')
            ->assertOk()
            ->assertJsonPath('data.home.hero_image', '/media/hero.jpg')
            ->assertJsonCount(3, 'data.home.studio_stats');
    }

    public function test_admin_can_edit_and_clear_home_content(): void
    {
        $payload = $this->getJson('/api/admin/settings')->json('data');
        $payload['home']['hero_title'] = "Nuevo\ntítulo";
        $payload['home']['hero_image'] = '';
        $payload['home']['marquee'] = ['Uno', '  ', 'Dos'];
        $payload['home']['studio_stats'] = [['value' => '10', 'label' => 'años', 'detail' => ''], ['value' => '', 'label' => '', 'detail' => '']];

        $this->putJson('/api/admin/settings', $payload)
            ->assertOk()
            ->assertJsonPath('data.home.hero_title', "Nuevo\ntítulo")
            ->assertJsonPath('data.home.hero_image', '')
            ->assertJsonPath('data.home.marquee', ['Uno', 'Dos'])
            ->assertJsonCount(1, 'data.home.studio_stats');
    }

    public function test_saving_without_home_keeps_the_saved_home(): void
    {
        $payload = $this->getJson('/api/admin/settings')->json('data');
        unset($payload['home']);

        $this->putJson('/api/admin/settings', $payload)->assertOk();

        $this->assertSame('/media/hero.jpg', Setting::site()['home']['hero_image']);
    }

    public function test_home_text_is_length_limited(): void
    {
        $payload = $this->getJson('/api/admin/settings')->json('data');
        $payload['home']['hero_title'] = str_repeat('a', 500);

        $this->putJson('/api/admin/settings', $payload)
            ->assertStatus(422)
            ->assertJsonValidationErrors('home.hero_title');
    }

    public function test_public_settings_include_page_content(): void
    {
        $this->getJson('/api/settings')
            ->assertOk()
            ->assertJsonPath('data.pages.heroes.services.image', '/media/tools.jpg')
            ->assertJsonCount(3, 'data.pages.contact_tips');
    }

    public function test_admin_can_edit_page_content_and_keeps_it_when_omitted(): void
    {
        $payload = $this->getJson('/api/admin/settings')->json('data');
        $payload['pages']['heroes']['team']['title'] = 'Nuestro equipo';
        $payload['pages']['contact_tips'] = [['title' => 'En bus', 'text' => 'Ruta 5'], ['title' => '', 'text' => '']];

        $this->putJson('/api/admin/settings', $payload)
            ->assertOk()
            ->assertJsonPath('data.pages.heroes.team.title', 'Nuestro equipo')
            ->assertJsonPath('data.pages.heroes.shop.image', '/media/interior-detail.jpg')
            ->assertJsonCount(1, 'data.pages.contact_tips');

        unset($payload['pages']);
        $this->putJson('/api/admin/settings', $payload)->assertOk();
        $this->assertSame('Nuestro equipo', Setting::site()['pages']['heroes']['team']['title']);
    }
}
