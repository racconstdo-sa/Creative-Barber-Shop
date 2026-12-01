<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\NotificationLog;
use App\Models\Service;
use App\Models\User;
use App\Models\WaitlistEntry;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class WaitlistTest extends TestCase
{
    use RefreshDatabase;

    private Barber $diego;
    private Barber $sofia;
    private Service $corte;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Carbon::setTestNow(Carbon::parse('2026-11-19 09:00:00', config('app.timezone')));
        $this->diego = Barber::where('slug', 'diego-marroquin')->firstOrFail();
        $this->sofia = Barber::where('slug', 'sofia-aguilar')->firstOrFail();
        foreach ([$this->diego, $this->sofia] as $b) {
            $b->update(['work_days' => [0, 1, 2, 3, 4, 5, 6]]);
        }
        $this->corte = Service::where('slug', 'corte-clasico')->firstOrFail();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function tomorrow(): string
    {
        return Carbon::tomorrow()->toDateString();
    }

    private function join(array $overrides = [])
    {
        return $this->postJson('/api/waitlist', array_merge([
            'service_id' => $this->corte->id,
            'barber_id' => $this->diego->id,
            'date' => $this->tomorrow(),
            'time_from' => '10:00',
            'time_to' => '10:30',
            'customer_name' => 'Marta López',
            'customer_phone' => '4444 1111',
        ], $overrides));
    }

    public function test_cancellation_notifies_matching_waitlist_entries(): void
    {
        $code = $this->postJson('/api/appointments', [
            'service_id' => $this->corte->id, 'barber_id' => $this->diego->id, 'date' => $this->tomorrow(),
            'start_time' => '10:00', 'customer_name' => 'Ana', 'customer_phone' => '5555 1234',
        ])->assertCreated()->json('appointment.code');

        $this->join()->assertCreated();
        $this->join(['barber_id' => $this->sofia->id, 'customer_phone' => '4444 2222', 'customer_name' => 'Otro'])->assertCreated();
        // El mismo teléfono no se anota dos veces para el mismo día y servicio.
        $this->join()->assertStatus(422);

        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
        $appointment = Appointment::where('code', $code)->firstOrFail();
        $this->patchJson("/api/admin/appointments/{$appointment->id}", ['status' => 'cancelled'])->assertOk();

        $marta = WaitlistEntry::where('customer_phone', '4444 1111')->firstOrFail();
        $this->assertSame(WaitlistEntry::STATUS_NOTIFIED, $marta->status);
        // La entrada de otro barbero no se avisa por un lugar de Diego.
        $this->assertSame(WaitlistEntry::STATUS_WAITING, WaitlistEntry::where('customer_phone', '4444 2222')->value('status'));

        $log = NotificationLog::where('type', 'waitlist.slot_available')->sole();
        $this->assertStringContainsString('10:00', $log->body);
        $this->assertStringContainsString('/reservar?service=corte-clasico&barber=diego-marroquin&date='.$this->tomorrow(), $log->body);
    }

    public function test_rescheduling_away_frees_the_original_slot(): void
    {
        $this->join(['barber_id' => null])->assertCreated();

        // Sin nada liberado no hay aviso.
        $this->assertSame(0, NotificationLog::where('type', 'waitlist.slot_available')->count());

        $code = $this->postJson('/api/appointments', [
            'service_id' => $this->corte->id, 'barber_id' => $this->diego->id, 'date' => $this->tomorrow(),
            'start_time' => '10:00', 'customer_name' => 'Ana', 'customer_phone' => '5555 1234',
        ])->assertCreated()->json('appointment.code');

        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
        $appointment = Appointment::where('code', $code)->firstOrFail();
        $this->patchJson("/api/admin/appointments/{$appointment->id}", ['start_time' => '15:00'])->assertOk();

        $this->assertSame(1, NotificationLog::where('type', 'waitlist.slot_available')->count());
    }

    public function test_admin_lists_and_removes_entries_and_old_ones_expire(): void
    {
        $this->join()->assertCreated();
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());

        $id = $this->getJson('/api/admin/waitlist')->assertOk()->assertJsonCount(1, 'data')->json('data.0.id');
        $this->deleteJson("/api/admin/waitlist/{$id}")->assertOk();
        $this->assertSame(WaitlistEntry::STATUS_CANCELLED, WaitlistEntry::find($id)->status);

        WaitlistEntry::create([
            'service_id' => $this->corte->id, 'date' => Carbon::yesterday(), 'customer_name' => 'Viejo',
            'customer_phone' => '4444 9999', 'status' => WaitlistEntry::STATUS_WAITING,
        ]);
        $this->artisan('app:expire-waitlist')->assertSuccessful();
        $this->assertSame(WaitlistEntry::STATUS_EXPIRED, WaitlistEntry::where('customer_name', 'Viejo')->value('status'));
    }

    public function test_calendar_marks_working_days(): void
    {
        $this->getJson("/api/barbers/{$this->diego->slug}/calendar?service_id={$this->corte->id}&days=3")
            ->assertOk()
            ->assertJsonPath('data.1.works', true);
    }
}
