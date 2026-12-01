<?php

namespace Tests\Feature;

use App\Models\Setting;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class LocaleTest extends TestCase
{
    use RefreshDatabase;

    public function test_code_prefix_comes_from_settings(): void
    {
        $this->assertSame('CB', Setting::codePrefix());
        Setting::saveSite(['code_prefix' => 'nv']);
        $this->assertSame('NV', Setting::codePrefix());
        Setting::saveSite(['code_prefix' => 'demasiado']);
        $this->assertSame('CB', Setting::codePrefix());
    }

    public function test_validation_messages_are_in_spanish(): void
    {
        $this->postJson('/api/auth/register', ['email' => 'no-es-correo'])
            ->assertStatus(422)
            ->assertJsonPath('errors.email.0', 'El correo tiene que ser un correo válido.')
            ->assertJsonPath('errors.name.0', 'Completá el nombre.');
    }
}
