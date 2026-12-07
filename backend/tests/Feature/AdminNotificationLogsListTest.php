<?php

namespace Tests\Feature;

use App\Models\NotificationLog;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminNotificationLogsListTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
        NotificationLog::query()->delete();
    }

    private function make(int $count, string $status, string $recipient = 'cliente@lista.test'): void
    {
        for ($i = 0; $i < $count; $i++) {
            NotificationLog::create(['type' => 'appointment.reminder', 'channel' => 'whatsapp', 'recipient' => $recipient, 'subject' => 'Recordatorio', 'body' => 'Mañana a las 10', 'status' => $status]);
        }
    }

    public function test_counts_by_status_follow_the_search_but_not_the_status_filter(): void
    {
        $this->make(3, 'sent');
        $this->make(2, 'failed');
        $this->make(4, 'logged', 'otro@lista.test');

        $this->getJson('/api/admin/notification-logs?status=failed')->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('summary.all', 9)
            ->assertJsonPath('summary.sent', 3)
            ->assertJsonPath('summary.failed', 2)
            ->assertJsonPath('summary.logged', 4);

        $this->getJson('/api/admin/notification-logs?q=otro@')->assertOk()
            ->assertJsonPath('summary.all', 4)
            ->assertJsonPath('summary.logged', 4)
            ->assertJsonMissingPath('summary.sent');
    }

    public function test_search_treats_percent_as_text(): void
    {
        $this->make(2, 'sent');
        $this->getJson('/api/admin/notification-logs?q=' . urlencode('%'))->assertOk()->assertJsonCount(0, 'data');
    }
}
