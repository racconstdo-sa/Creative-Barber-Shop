<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\Service;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SetupTest extends TestCase
{
    use RefreshDatabase;

    public function test_without_seed_demo_the_seeder_only_loads_settings(): void
    {
        config(['app.seed_demo' => false]);
        $this->seed();

        $this->assertSame(0, User::count());
        $this->assertSame(0, Barber::count());
        $this->assertSame(0, Service::count());
        $this->getJson('/api/settings')->assertOk()->assertJsonPath('data.name', 'Creative Barber Shop');
    }

    public function test_create_admin_command_creates_and_promotes(): void
    {
        $this->artisan('app:create-admin', ['--email' => 'Duenio@Example.com', '--name' => 'Dueño', '--password' => 'una-clave-larga'])
            ->assertSuccessful();

        $admin = User::where('email', 'duenio@example.com')->firstOrFail();
        $this->assertSame(User::ROLE_ADMIN, $admin->role);
        $this->assertTrue(Hash::check('una-clave-larga', $admin->password));
        $this->assertTrue($admin->hasVerifiedEmail());

        // --if-none no crea un segundo admin.
        $this->artisan('app:create-admin', ['--email' => 'otro@example.com', '--password' => 'otra-clave-larga', '--if-none' => true])
            ->assertSuccessful();
        $this->assertDatabaseMissing('users', ['email' => 'otro@example.com']);
    }

    public function test_create_admin_rejects_short_password(): void
    {
        $this->artisan('app:create-admin', ['--email' => 'a@example.com', '--name' => 'A', '--password' => 'corta'])
            ->assertExitCode(1);
        $this->assertDatabaseMissing('users', ['email' => 'a@example.com']);
    }

    public function test_admin_links_an_account_to_a_barber(): void
    {
        $this->seed();
        $admin = User::where('email', 'admin@creativebarbershop.test')->firstOrFail();
        $diego = Barber::where('slug', 'diego-marroquin')->firstOrFail();
        $sofia = Barber::where('slug', 'sofia-aguilar')->firstOrFail();
        $account = User::create(['name' => 'Nuevo', 'email' => 'nuevo@example.com', 'password' => 'una-clave-larga', 'role' => User::ROLE_BARBER]);

        Sanctum::actingAs($admin);

        // Diego ya está vinculado a su cuenta de demo.
        $this->putJson("/api/admin/users/{$account->id}/barber", ['barber_id' => $diego->id])->assertStatus(422);

        $this->putJson("/api/admin/users/{$account->id}/barber", ['barber_id' => $sofia->id])->assertStatus(422);

        $kevin = Barber::where('slug', 'kevin-ordonez')->firstOrFail();
        $this->putJson("/api/admin/users/{$account->id}/barber", ['barber_id' => $kevin->id])
            ->assertOk()
            ->assertJsonPath('user.barber_id', $kevin->id)
            ->assertJsonPath('user.barber_name', $kevin->name);

        $this->putJson("/api/admin/users/{$account->id}/barber", ['barber_id' => null])
            ->assertOk()
            ->assertJsonPath('user.barber_id', null);
    }

    public function test_barber_with_past_appointments_is_hidden_not_deleted(): void
    {
        $this->seed();
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());

        $diego = Barber::where('slug', 'diego-marroquin')->firstOrFail();
        $count = Appointment::where('barber_id', $diego->id)->count();
        $this->assertGreaterThan(0, $count);

        $this->deleteJson("/api/admin/barbers/{$diego->id}")->assertOk();
        $this->assertFalse($diego->fresh()->is_active);
        $this->assertSame($count, Appointment::where('barber_id', $diego->id)->count());
    }

    public function test_test_mail_command_reports_missing_resend_key(): void
    {
        config(['mail.default' => 'resend', 'services.resend.key' => null, 'mail.from.address' => 'hola@example.com']);
        $this->artisan('app:test-mail', ['to' => 'yo@example.com'])->assertExitCode(1);
    }

    public function test_test_mail_command_sends(): void
    {
        config(['mail.default' => 'array', 'mail.from.address' => 'hola@example.com']);
        $this->artisan('app:test-mail', ['to' => 'yo@example.com'])->assertSuccessful();

        $sent = app('mail.manager')->mailer('array')->getSymfonyTransport()->messages();
        $this->assertCount(1, $sent);
        $this->assertSame('yo@example.com', $sent->first()->getEnvelope()->getRecipients()[0]->getAddress());
    }
}
