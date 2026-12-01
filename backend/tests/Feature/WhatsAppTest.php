<?php

namespace Tests\Feature;

use App\Models\NotificationLog;
use App\Services\NotificationLogService;
use App\Services\WhatsAppService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class WhatsAppTest extends TestCase
{
    use RefreshDatabase;

    private function logFor(string $phone): NotificationLog
    {
        return NotificationLog::create([
            'type' => 'appointment.reminder',
            'channel' => 'whatsapp',
            'recipient' => $phone,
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

    public function test_meta_sends_template_with_body_parameter(): void
    {
        config(['services.whatsapp' => array_merge(config('services.whatsapp'), [
            'provider' => 'meta', 'token' => 'tok', 'phone_number_id' => '123456', 'template' => 'aviso_general', 'template_lang' => 'es',
        ])]);
        Http::fake(['graph.facebook.com/*' => Http::response(['messages' => [['id' => 'wamid.X']]], 200)]);

        $log = $this->logFor('5555 1234');
        app(NotificationLogService::class)->attemptSend($log);

        Http::assertSent(function (Request $request) {
            return str_contains($request->url(), '/123456/messages')
                && $request->hasHeader('Authorization', 'Bearer tok')
                && $request['to'] === '50255551234'
                && $request['type'] === 'template'
                && $request['template']['name'] === 'aviso_general'
                && ! str_contains($request['template']['components'][0]['parameters'][0]['text'], "\n");
        });
        $this->assertSame('sent', $log->fresh()->status);
        $this->assertSame('wamid.X', $log->fresh()->meta['message_id']);
    }

    public function test_meta_without_template_sends_text(): void
    {
        config(['services.whatsapp' => array_merge(config('services.whatsapp'), [
            'provider' => 'meta', 'token' => 'tok', 'phone_number_id' => '123456', 'template' => null,
        ])]);
        Http::fake(['graph.facebook.com/*' => Http::response(['messages' => [['id' => 'wamid.Y']]], 200)]);

        app(NotificationLogService::class)->attemptSend($this->logFor('55551234'));

        Http::assertSent(fn (Request $r) => $r['type'] === 'text' && str_contains($r['text']['body'], 'CN-ABC123'));
    }

    public function test_twilio_and_provider_errors_are_recorded(): void
    {
        config(['services.whatsapp' => array_merge(config('services.whatsapp'), [
            'provider' => 'twilio', 'twilio_sid' => 'AC1', 'twilio_token' => 'secret', 'twilio_from' => '+14155238886',
        ])]);
        Http::fake(['api.twilio.com/*' => Http::response(['message' => 'Invalid To number'], 400)]);

        $log = $this->logFor('55551234');
        app(NotificationLogService::class)->attemptSend($log);

        Http::assertSent(fn (Request $r) => $r['To'] === 'whatsapp:+50255551234' && $r['From'] === 'whatsapp:+14155238886');
        $this->assertSame('failed', $log->fresh()->status);
        $this->assertStringContainsString('Invalid To number', $log->fresh()->meta['error']);
    }

    public function test_without_provider_keeps_a_wa_me_link(): void
    {
        config(['services.whatsapp.provider' => null, 'services.whatsapp.webhook_url' => null]);
        Http::fake();

        $log = $this->logFor('5555 1234');
        app(NotificationLogService::class)->attemptSend($log);

        Http::assertNothingSent();
        $this->assertSame('logged', $log->fresh()->status);
        $this->assertStringStartsWith('https://wa.me/50255551234?text=', $log->fresh()->meta['wa_link']);
    }

    public function test_test_command_requires_configuration(): void
    {
        config(['services.whatsapp.provider' => null, 'services.whatsapp.webhook_url' => null]);
        $this->artisan('app:test-whatsapp', ['phone' => '55551234'])->assertExitCode(1);
    }
}
