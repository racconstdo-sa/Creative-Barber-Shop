<?php

namespace Tests\Feature;

use App\Models\Setting;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SharePreviewTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(\Database\Seeders\SettingsSeeder::class);
        config(['app.frontend_url' => 'https://mibarberia.com']);
    }

    public function test_home_and_inner_pages_have_open_graph(): void
    {
        $this->get('/_preview')
            ->assertOk()
            ->assertSee('<meta property="og:site_name" content="Creative Barber Shop">', false)
            ->assertSee('content="https://mibarberia.com/media/hero.jpg"', false);

        $this->get('/_preview/servicios')
            ->assertOk()
            ->assertSee('og:title" content="Todo lo que se hace acá · Creative Barber Shop"', false)
            ->assertSee('content="https://mibarberia.com/media/tools.jpg"', false)
            ->assertSee('<link rel="canonical" href="https://mibarberia.com/servicios">', false);
    }

    public function test_private_links_do_not_leak_and_are_noindex(): void
    {
        $this->get('/_preview/turno/'.str_repeat('a', 40))
            ->assertOk()
            ->assertSee('<meta name="robots" content="noindex">', false)
            ->assertDontSee(str_repeat('a', 40));
    }

    public function test_text_is_escaped(): void
    {
        $site = Setting::site();
        $site['name'] = 'Barbería "<script>"';
        Setting::saveSite($site);

        $this->get('/_preview')->assertOk()->assertDontSee('<script>', false);
    }
}
