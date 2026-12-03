<?php

namespace Tests\Feature;

use App\Jobs\SendNotification;
use App\Models\NotificationLog;
use App\Models\User;
use App\Services\NotificationLogService;
use App\Services\WhatsAppService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class WhatsAppTest extends TestCase
{
    use RefreshDatabase;

    private function linked(): void
    {
        config(['services.whatsapp.service_url' => 'http://whatsapp:3000', 'services.whatsapp.token' => 'secreto']);
    }

    private function logFor(string $phone, ?string $fallbackEmail = null): NotificationLog
    {
        return NotificationLog::create([
            'type' => 'appointment.reminder',
            'channel' => 'whatsapp',
            'recipient' => $phone,
            'fallback_email' => $fallbackEmail,
            'subject' => 'Recordatorio',
            'body' => "Recordatorio: cita CN-ABC123 mañana a las 10:00.\nTe esperamos.",
            'status' => 'logged',
        ]);
    }

    public function test_phone_normalization(): void
    {
        $this->assertSame('50255551234', WhatsAppService::normalize('5555-1234'));
        $this->assertSame('50255551234', WhatsAppService::normalize('+502 5555 1234'));
        $this->assertSame('5215512345678', WhatsAppService::normalize('+52 1 55 1234 5678'));
        $this->assertNull(WhatsAppService::normalize('123'));
        $this->assertNull(WhatsAppService::normalize(null));
    }

    public function test_message_goes_to_the_service_queue_with_its_log_id(): void
    {
        $this->linked();
        Http::fake(['whatsapp:3000/send' => Http::response(['queued' => true, 'position' => 3], 202)]);

        $log = $this->logFor('5555 1234');
        app(NotificationLogService::class)->attemptSend($log);

        Http::assertSent(fn (Request $r) => $r->url() === 'http://whatsapp:3000/send'
            && $r->hasHeader('X-Whatsapp-Token', 'secreto')
            && $r['to'] === '50255551234'
            && $r['ref'] === (string) $log->id
            && str_contains($r['message'], "CN-ABC123 mañana a las 10:00.\nTe esperamos."));
        $this->assertSame('queued', $log->fresh()->status);
        $this->assertSame(3, $log->fresh()->meta['position']);

        // Ya en la cola: reintentar no lo vuelve a mandar.
        app(NotificationLogService::class)->attemptSend($log->fresh());
        Http::assertSentCount(1);
    }

    public function test_cover_notice_goes_with_the_photo_and_plain_ones_without(): void
    {
        $this->linked();
        Http::fake(['whatsapp:3000/send' => Http::response(['queued' => true, 'position' => 1], 202)]);

        $withCover = $this->logFor('55551234');
        $withCover->update(['meta' => ['whatsapp_cover' => true]]);
        $plain = $this->logFor('55559999');
        app(NotificationLogService::class)->attemptSend($withCover->fresh());
        app(NotificationLogService::class)->attemptSend($plain);

        Http::assertSent(fn (Request $r) => $r['to'] === '50255551234'
            && $r['image']['mimetype'] === 'image/jpeg'
            && base64_decode($r['image']['data']) === file_get_contents(resource_path('images/whatsapp-portada.jpg'))
            && str_contains($r['message'], 'CN-ABC123'));
        Http::assertSent(fn (Request $r) => $r['to'] === '50255559999' && ! isset($r['image']));

        // Sin foto configurada sale igual, solo texto.
        config(['services.whatsapp.cover_image' => '/no/existe.jpg']);
        $this->assertNull(WhatsAppService::image(config('services.whatsapp.cover_image')));
    }

    public function test_service_reports_sent_and_failed(): void
    {
        $this->linked();
        $sent = $this->logFor('55551234');
        $failed = $this->logFor('55559999');
        $sent->update(['status' => 'queued']);
        $failed->update(['status' => 'queued']);

        $this->postJson('/api/whatsapp/events', ['type' => 'result', 'ref' => $sent->id, 'status' => 'sent'])->assertStatus(401);

        $headers = ['X-Whatsapp-Token' => 'secreto'];
        $this->postJson('/api/whatsapp/events', ['type' => 'result', 'ref' => $sent->id, 'status' => 'sent', 'message_id' => 'true_502@c.us_ABC'], $headers)->assertOk();
        $this->postJson('/api/whatsapp/events', ['type' => 'result', 'ref' => $failed->id, 'status' => 'failed', 'error' => 'El número +50255559999 no tiene WhatsApp.'], $headers)->assertOk();

        $this->assertSame('sent', $sent->fresh()->status);
        $this->assertNotNull($sent->fresh()->sent_at);
        $this->assertSame('true_502@c.us_ABC', $sent->fresh()->meta['message_id']);
        $this->assertSame('failed', $failed->fresh()->status);
        $this->assertStringContainsString('no tiene WhatsApp', $failed->fresh()->meta['error']);
    }

    public function test_number_without_whatsapp_falls_back_to_email(): void
    {
        $this->linked();
        config(['mail.default' => 'smtp', 'mail.from.address' => 'hola@barberia.test']);
        Mail::fake();
        $log = $this->logFor('55559999', 'cliente@correo.test');
        $log->update(['status' => 'queued']);

        $this->postJson('/api/whatsapp/events', ['type' => 'result', 'ref' => $log->id, 'status' => 'failed', 'error' => 'no tiene WhatsApp'], ['X-Whatsapp-Token' => 'secreto'])->assertOk();

        $log->refresh();
        $this->assertSame('email', $log->channel);
        $this->assertSame('cliente@correo.test', $log->recipient);
        $this->assertSame('sent', $log->status);
        $this->assertSame('55559999', $log->meta['whatsapp_to']);
    }

    public function test_unlinked_number_keeps_the_message_and_retries_when_linked(): void
    {
        $this->linked();
        Http::fake(['whatsapp:3000/send' => Http::response(['message' => 'WhatsApp no está vinculado.'], 409)]);

        $log = $this->logFor('55551234');
        app(NotificationLogService::class)->attemptSend($log);

        $this->assertSame('logged', $log->fresh()->status);
        $this->assertSame('whatsapp_disconnected', $log->fresh()->meta['skip_reason']);
        $this->assertStringStartsWith('https://wa.me/50255551234?text=', $log->fresh()->meta['wa_link']);

        Bus::fake();
        $this->postJson('/api/whatsapp/events', ['type' => 'status', 'status' => 'connected'], ['X-Whatsapp-Token' => 'secreto'])
            ->assertOk()->assertJson(['retried' => 1]);
        Bus::assertDispatched(SendNotification::class, fn ($job) => $job->notificationLogId === $log->id);
    }

    public function test_unlinked_number_uses_email_when_there_is_one(): void
    {
        $this->linked();
        config(['mail.default' => 'smtp', 'mail.from.address' => 'hola@barberia.test']);
        Mail::fake();
        Http::fake(['whatsapp:3000/send' => Http::response(['message' => 'WhatsApp no está vinculado.'], 409)]);

        $log = $this->logFor('55551234', 'cliente@correo.test');
        app(NotificationLogService::class)->attemptSend($log);

        $this->assertSame('email', $log->fresh()->channel);
        $this->assertSame('sent', $log->fresh()->status);
    }

    public function test_customers_get_whatsapp_first_when_the_service_is_set_up(): void
    {
        $this->assertSame('email', NotificationLogService::customerTarget('a@b.test', '55551234')['channel']);

        $this->linked();
        $this->assertSame(
            ['channel' => 'whatsapp', 'recipient' => '55551234', 'fallback_email' => 'a@b.test'],
            NotificationLogService::customerTarget('a@b.test', '55551234'),
        );
        $this->assertSame('email', NotificationLogService::customerTarget('a@b.test', '12')['channel']);
        $this->assertSame('system', NotificationLogService::customerTarget(null, null)['channel']);
    }

    public function test_without_service_keeps_a_wa_me_link(): void
    {
        config(['services.whatsapp.service_url' => null, 'services.whatsapp.token' => null]);
        Http::fake();

        $log = $this->logFor('5555 1234');
        app(NotificationLogService::class)->attemptSend($log);

        Http::assertNothingSent();
        $this->assertSame('logged', $log->fresh()->status);
        $this->assertStringStartsWith('https://wa.me/50255551234?text=', $log->fresh()->meta['wa_link']);
    }

    public function test_admin_sees_qr_and_can_unlink(): void
    {
        $this->seed();
        $this->linked();
        Http::fake([
            'whatsapp:3000/status' => Http::response(['status' => 'qr_pending', 'qr' => 'data:image/png;base64,AAA', 'me' => null, 'queue' => ['pending' => 0]]),
            'whatsapp:3000/logout' => Http::response(['ok' => true]),
        ]);
        Sanctum::actingAs(User::where('role', User::ROLE_ADMIN)->firstOrFail());

        $this->getJson('/api/admin/whatsapp')
            ->assertOk()->assertJsonPath('data.status', 'qr_pending')->assertJsonPath('data.qr', 'data:image/png;base64,AAA');
        $this->postJson('/api/admin/whatsapp/logout')->assertOk();
        Http::assertSent(fn (Request $r) => $r->url() === 'http://whatsapp:3000/logout');

        Sanctum::actingAs(User::where('role', User::ROLE_CLIENT)->firstOrFail());
        $this->getJson('/api/admin/whatsapp')->assertForbidden();
    }

    public function test_test_command_requires_configuration(): void
    {
        config(['services.whatsapp.service_url' => null, 'services.whatsapp.token' => null]);
        $this->artisan('app:test-whatsapp', ['phone' => '55551234'])->assertExitCode(1);
    }
}
