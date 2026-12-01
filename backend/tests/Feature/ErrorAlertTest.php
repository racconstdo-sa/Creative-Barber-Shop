<?php

namespace Tests\Feature;

use App\Services\ErrorAlertService;
use Illuminate\Support\Facades\Mail;
use RuntimeException;
use Tests\TestCase;

class ErrorAlertTest extends TestCase
{
    public function test_sends_one_alert_per_error_every_15_minutes(): void
    {
        config(['app.alert_email' => 'dueno@example.com', 'app.error_alerts' => true, 'mail.default' => 'array', 'mail.from.address' => 'sistema@example.com']);
        $service = app(ErrorAlertService::class);

        $e = new RuntimeException('Se cayó algo');
        $service->notify($e);
        $service->notify($e);
        $service->notify(new RuntimeException('Otro error distinto')); // otra línea → otro aviso

        $messages = app('mail.manager')->mailer('array')->getSymfonyTransport()->messages();
        $this->assertCount(2, $messages);
        $this->assertSame('dueno@example.com', $messages->first()->getEnvelope()->getRecipients()[0]->getAddress());
        $this->assertStringContainsString('Se cayó algo', $messages->first()->getOriginalMessage()->getTextBody());
    }

    public function test_disabled_without_email(): void
    {
        config(['app.alert_email' => null, 'app.error_alerts' => true]);
        $this->assertFalse(app(ErrorAlertService::class)->enabled());
    }
}
