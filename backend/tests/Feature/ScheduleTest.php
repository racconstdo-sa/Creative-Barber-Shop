<?php

namespace Tests\Feature;

use App\Models\Barber;
use App\Models\Service;
use App\Models\User;
use App\Services\SlotService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ScheduleTest extends TestCase
{
    use RefreshDatabase;

    private Barber $diego;
    private Service $corte;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        // Jueves 19/11/2026 temprano: todo el día disponible.
        Carbon::setTestNow(Carbon::parse('2026-11-19 07:00:00', config('app.timezone')));
        $this->diego = Barber::where('slug', 'diego-marroquin')->firstOrFail();
        $this->corte = Service::where('slug', 'corte-clasico')->firstOrFail(); // 45 min
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function saveSchedule(array $schedule)
    {
        return $this->putJson("/api/admin/barbers/{$this->diego->id}", [
            'name' => $this->diego->name,
            'title' => $this->diego->title,
            'schedule' => $schedule,
        ]);
    }

    private function slots(string $date): array
    {
        return app(SlotService::class)->slotsFor($this->diego->fresh(), $this->corte, Carbon::parse($date));
    }

    public function test_per_day_hours_and_breaks(): void
    {
        $this->saveSchedule([
            '4' => ['start' => '09:00', 'end' => '13:00', 'breaks' => [['start' => '11:00', 'end' => '11:30']]], // jueves
            '6' => ['start' => '12:00', 'end' => '16:00'], // sábado
        ])->assertOk()->assertJsonPath('data.work_days', [4, 6]);

        $thursday = $this->slots('2026-11-19');
        $this->assertSame('09:00', $thursday[0]);
        $this->assertNotContains('10:30', $thursday, '10:30 + 45 min se pisa con el descanso de 11:00.');
        $this->assertNotContains('11:00', $thursday);
        $this->assertContains('11:30', $thursday);
        $this->assertSame('12:00', end($thursday), 'El último turno de 45 min tiene que terminar antes de las 13:00.');

        $this->assertSame('12:00', $this->slots('2026-11-21')[0]);
        $this->assertSame([], $this->slots('2026-11-20'), 'El viernes no trabaja.');
    }

    public function test_break_outside_hours_is_rejected(): void
    {
        $this->saveSchedule(['1' => ['start' => '10:00', 'end' => '12:00', 'breaks' => [['start' => '12:30', 'end' => '13:00']]]])
            ->assertStatus(422);
        $this->saveSchedule(['1' => null])->assertStatus(422);
    }

    public function test_shop_closure_blocks_every_barber(): void
    {
        $this->assertNotEmpty($this->slots('2026-11-24'));

        $this->postJson('/api/admin/closures', ['date' => '2026-11-24', 'reason' => 'Feriado'])->assertCreated();
        $this->postJson('/api/admin/closures', ['date' => '2026-11-24'])->assertStatus(422);

        $this->assertSame([], $this->slots('2026-11-24'));
        $sofia = Barber::where('slug', 'sofia-aguilar')->firstOrFail();
        $this->assertSame([], app(SlotService::class)->slotsFor($sofia, $this->corte, Carbon::parse('2026-11-24')));

        $day = collect($this->getJson("/api/barbers/{$this->diego->slug}/calendar?service_id={$this->corte->id}&days=7")->json('data'))
            ->firstWhere('date', '2026-11-24');
        $this->assertTrue($day['closed']);
        $this->assertFalse($day['works'], 'Un día cerrado no ofrece lista de espera.');

        $id = $this->getJson('/api/admin/closures')->json('data.0.id');
        $this->deleteJson("/api/admin/closures/{$id}")->assertOk();
        $this->assertNotEmpty($this->slots('2026-11-24'));
    }

    public function test_simple_schedule_still_works(): void
    {
        $this->diego->update(['schedule' => null, 'work_days' => [1, 2, 3, 4, 5], 'start_time' => '10:00', 'end_time' => '12:00']);
        $this->assertSame(['10:00', '10:30', '11:00'], $this->slots('2026-11-19'));
    }
}
