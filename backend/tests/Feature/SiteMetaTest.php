<?php

namespace Tests\Feature;

use App\Models\Setting;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SiteMetaTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(\Database\Seeders\SettingsSeeder::class);
        config(['app.frontend_url' => 'https://mibarberia.com']);
    }

    public function test_manifest_uses_site_name_and_palette(): void
    {
        $site = Setting::site();
        $site['name'] = 'La Navaja Fina';
        $site['short_name'] = 'Navaja Fina Barbería';
        $site['palette']['ink'] = '#112233';
        Setting::saveSite($site);

        $this->get('/manifest.webmanifest')
            ->assertOk()
            ->assertHeader('Content-Type', 'application/manifest+json; charset=utf-8')
            ->assertJsonPath('name', 'La Navaja Fina')
            ->assertJsonPath('short_name', 'Navaja Fina')
            ->assertJsonPath('theme_color', '#112233')
            ->assertJsonPath('start_url', '/?source=pwa');
    }

    public function test_sitemap_and_robots_use_the_public_url(): void
    {
        $this->get('/sitemap.xml')
            ->assertOk()
            ->assertSee('<loc>https://mibarberia.com/servicios</loc>', false);

        $this->get('/robots.txt')
            ->assertOk()
            ->assertSee('Sitemap: https://mibarberia.com/sitemap.xml')
            ->assertSee('Disallow: /admin');
    }
}
