<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\Review;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminReviewsListTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
    }

    /** Reseñas completadas, cada una con su cita (appointment_id es único). */
    private function makeReviews(int $count, bool $published, ?int $barberId = null): void
    {
        $template = Appointment::firstOrFail();
        $barberId ??= $template->barber_id;
        for ($i = 0; $i < $count; $i++) {
            $appointment = $template->replicate(['manage_token']);
            $appointment->code = 'T' . strtoupper(Str::random(7));
            $appointment->barber_id = $barberId;
            $appointment->save();

            Review::create([
                'appointment_id' => $appointment->id, 'barber_id' => $barberId, 'token' => Str::random(40),
                'customer_name' => "Cliente {$i}", 'rating' => 5, 'is_published' => $published,
                // Todas en el mismo segundo: el orden tiene que ser estable igual.
                'requested_at' => now(), 'submitted_at' => now(),
            ]);
        }
    }

    public function test_lists_by_pages_without_repeating_reviews(): void
    {
        $this->makeReviews(45, false);

        $ids = collect();
        foreach ([1, 2, 3] as $page) {
            $res = $this->getJson("/api/admin/reviews?status=unpublished&page={$page}")->assertOk()
                ->assertJsonPath('meta.total', 45)
                ->assertJsonPath('meta.last_page', 3);
            $ids = $ids->merge(collect($res->json('data'))->pluck('id'));
        }

        $this->assertCount(45, $ids->unique());
    }

    public function test_counts_by_status_follow_the_barber_filter(): void
    {
        $other = Barber::where('id', '!=', Appointment::firstOrFail()->barber_id)->firstOrFail();
        $this->makeReviews(3, true);
        $this->makeReviews(2, false);
        $this->makeReviews(4, false, $other->id);

        $this->getJson('/api/admin/reviews?status=published')->assertOk()
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('summary.all', 9)
            ->assertJsonPath('summary.published', 3)
            ->assertJsonPath('summary.unpublished', 6);

        $this->getJson("/api/admin/reviews?barber_id={$other->id}")->assertOk()
            ->assertJsonCount(4, 'data')
            ->assertJsonPath('summary.all', 4)
            ->assertJsonPath('summary.published', 0);
    }
}
