<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\NotificationLog;
use App\Models\Review;
use App\Models\Service;
use App\Models\Setting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ReviewTest extends TestCase
{
    use RefreshDatabase;

    private Appointment $appointment;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Carbon::setTestNow(Carbon::parse('2026-11-19 09:00:00', config('app.timezone')));

        $diego = Barber::where('slug', 'diego-marroquin')->firstOrFail();
        $diego->update(['work_days' => [0, 1, 2, 3, 4, 5, 6]]);
        $code = $this->bookAppointment([
            'service_id' => Service::where('slug', 'corte-clasico')->value('id'),
            'barber_id' => $diego->id,
            'date' => Carbon::today()->toDateString(),
            'start_time' => '11:00',
            'customer_name' => 'Marta López',
            'customer_phone' => '4444 1111',
        ])->assertCreated()->json('appointment.code');

        Sanctum::actingAs(User::where('email', 'diego@creativebarbershop.test')->firstOrFail());
        Carbon::setTestNow(Carbon::parse('2026-11-19 11:00:00', config('app.timezone')));
        $this->postJson('/api/barber/checkin', ['payment_method' => 'cash', 'code' => $code])->assertOk();
        $this->appointment = Appointment::where('code', $code)->firstOrFail();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_request_is_sent_once_after_the_configured_hours(): void
    {
        $this->artisan('app:send-review-requests')->assertSuccessful();
        $this->assertSame(0, Review::where('appointment_id', $this->appointment->id)->count(), 'Todavía no pasaron 2 horas.');

        Carbon::setTestNow(Carbon::parse('2026-11-19 13:30:00', config('app.timezone')));
        $this->artisan('app:send-review-requests')->assertSuccessful();
        $this->artisan('app:send-review-requests')->assertSuccessful();

        $review = Review::where('appointment_id', $this->appointment->id)->sole();
        $log = NotificationLog::where('type', 'review.request')->where('related_id', $review->id)->sole();
        $this->assertStringContainsString('/resena/'.$review->token, $log->body);
    }

    public function test_customer_submits_once_and_it_is_public_only_after_approval(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-11-19 13:30:00', config('app.timezone')));
        $this->artisan('app:send-review-requests')->assertSuccessful();
        $token = Review::where('appointment_id', $this->appointment->id)->sole()->token;

        $this->getJson("/api/reviews/{$token}")->assertOk()->assertJsonPath('review.open', true)->assertJsonPath('review.first_name', 'Marta');
        $this->postJson("/api/reviews/{$token}", ['rating' => 5, 'comment' => 'Excelente fade.'])->assertOk();
        $this->postJson("/api/reviews/{$token}", ['rating' => 1])->assertStatus(422);

        $this->getJson('/api/reviews')->assertOk()->assertJsonCount(0, 'data');

        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
        $id = $this->getJson('/api/admin/reviews')->assertOk()->assertJsonPath('by_barber.0.avg_rating', 5)->json('data.0.id');
        $this->patchJson("/api/admin/reviews/{$id}", ['is_published' => true])->assertOk();

        $this->getJson('/api/reviews')
            ->assertOk()
            ->assertJsonPath('data.0.name', 'Marta L.')
            ->assertJsonPath('data.0.rating', 5)
            ->assertJsonMissingPath('data.0.customer_name');

        $barbers = collect($this->getJson('/api/barbers')->json('data'))->keyBy('slug');
        $this->assertSame(5, (int) $barbers['diego-marroquin']['rating_avg']);
        $this->assertSame(1, $barbers['diego-marroquin']['rating_count']);
    }

    public function test_links_expire_and_requests_can_be_turned_off(): void
    {
        $site = Setting::site();
        $site['customer_rules'] = ['review_request_hours' => 0] + ($site['customer_rules'] ?? []);
        Setting::saveSite($site);

        Carbon::setTestNow(Carbon::parse('2026-11-19 13:30:00', config('app.timezone')));
        $this->artisan('app:send-review-requests')->assertSuccessful();
        $this->assertSame(0, Review::where('appointment_id', $this->appointment->id)->count());

        $review = Review::create([
            'appointment_id' => $this->appointment->id, 'token' => str_repeat('a', 40), 'customer_name' => 'Marta',
            'requested_at' => now()->subDays(Review::LINK_DAYS + 1),
        ]);
        $this->postJson("/api/reviews/{$review->token}", ['rating' => 4])->assertStatus(422);
    }
}
