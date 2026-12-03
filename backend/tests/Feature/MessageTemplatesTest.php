<?php

namespace Tests\Feature;

use App\Models\NotificationLog;
use App\Models\User;
use App\Services\MessageTemplates;
use App\Services\NotificationLogService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class MessageTemplatesTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): void
    {
        $this->seed();
        Sanctum::actingAs(User::where('role', User::ROLE_ADMIN)->firstOrFail());
    }

    private function payload(array $overrides = [], ?string $cover = null): array
    {
        $templates = [];
        foreach (MessageTemplates::CATALOG as $key => $def) {
            $templates[$key] = ['body' => $def['body'], 'cover' => $def['cover']];
        }

        return ['cover_image' => $cover, 'templates' => array_replace_recursive($templates, $overrides)];
    }

    public function test_render_fills_data_and_drops_optional_parts_without_data(): void
    {
        $vars = ['codigo' => 'CB-1', 'fecha' => '03/12/2026', 'hora' => '16:00'];

        $this->assertSame('Recordatorio: cita CB-1 el 03/12/2026 a las 16:00 con Diego.', MessageTemplates::render('appointment.reminder', $vars + ['barbero' => 'Diego']));
        $this->assertSame('Recordatorio: cita CB-1 el 03/12/2026 a las 16:00.', MessageTemplates::render('appointment.reminder', $vars + ['barbero' => '']));
        $this->assertSame('Hugo', MessageTemplates::firstName('HUGO DIAZ'));
    }

    public function test_admin_edits_a_message_and_new_notices_use_it(): void
    {
        $this->admin();
        Bus::fake();

        $this->getJson('/api/admin/notification-templates')
            ->assertOk()
            ->assertJsonPath('data.templates.0.key', 'appointment.created')
            ->assertJsonPath('data.templates.0.cover', true)
            ->assertJsonPath('data.has_cover', true);

        $this->putJson('/api/admin/notification-templates', $this->payload([
            'appointment.created' => ['body' => "¡Hola {nombre}! Tu cita es el {fecha} a las {hora}.\nVer: {enlace}", 'cover' => false],
            'appointment.reminder' => ['cover' => true],
        ]))->assertOk()->assertJsonPath('message', 'Mensajes guardados.');

        $log = app(NotificationLogService::class)->log([
            'type' => 'appointment.created', 'channel' => 'whatsapp', 'recipient' => '55551234',
            'template' => ['appointment.created', ['nombre' => 'Hugo', 'fecha' => '03/12/2026', 'hora' => '16:00', 'enlace' => 'https://x.test/turno/abc']],
            'meta' => ['code' => 'CB-1'],
        ]);

        $this->assertSame("¡Hola Hugo! Tu cita es el 03/12/2026 a las 16:00.\nVer: https://x.test/turno/abc", $log->body);
        $this->assertSame('appointment.created', $log->meta['template']);
        $this->assertArrayNotHasKey('whatsapp_cover', $log->meta);
        $this->assertSame('CB-1', $log->meta['code']);
        $this->assertTrue(MessageTemplates::wantsCover('appointment.reminder'));

        // Volver al texto de fábrica: se guarda como "sin personalizar".
        $this->putJson('/api/admin/notification-templates', $this->payload())->assertOk()
            ->assertJsonPath('data.templates.0.customized', false);
    }

    public function test_unknown_data_and_foreign_covers_are_rejected(): void
    {
        $this->admin();

        $this->putJson('/api/admin/notification-templates', $this->payload(['birthday' => ['body' => 'Hola {nombre}, tu cita {codigo}']]))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['templates.birthday.body']);

        $this->putJson('/api/admin/notification-templates', $this->payload([], 'https://otro-sitio.com/foto.jpg'))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['cover_image']);

        Sanctum::actingAs(User::where('role', User::ROLE_CLIENT)->firstOrFail());
        $this->getJson('/api/admin/notification-templates')->assertForbidden();
    }

    public function test_uploaded_cover_goes_out_by_whatsapp(): void
    {
        $this->admin();
        config(['services.whatsapp.service_url' => 'http://whatsapp:3000', 'services.whatsapp.token' => 'secreto']);
        Storage::fake('public');
        Http::fake(['whatsapp:3000/send' => Http::response(['queued' => true, 'position' => 1], 202)]);

        $url = $this->postJson('/api/admin/uploads', ['image' => UploadedFile::fake()->createWithContent('portada.jpg', file_get_contents(resource_path('images/whatsapp-portada.jpg')))])->assertOk()->json('url');
        $this->putJson('/api/admin/notification-templates', $this->payload([], $url))->assertOk()->assertJsonPath('data.cover_image', $url);

        $file = MessageTemplates::coverPath();
        $this->assertNotNull($file);
        $this->assertStringStartsWith(realpath(Storage::disk('public')->path('')), $file);
        $this->get('/api/notification-cover')->assertOk();

        $log = NotificationLog::create([
            'type' => 'appointment.created', 'channel' => 'whatsapp', 'recipient' => '55551234',
            'subject' => 'Cita', 'body' => 'Cita CB-1', 'status' => 'logged', 'meta' => ['whatsapp_cover' => true],
        ]);
        app(NotificationLogService::class)->attemptSend($log);

        Http::assertSent(fn (Request $r) => base64_decode($r['image']['data']) === file_get_contents($file));
    }
}
