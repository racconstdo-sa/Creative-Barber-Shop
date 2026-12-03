<?php

namespace Tests\Feature;

use App\Models\Barber;
use App\Models\NotificationLog;
use App\Models\Service;
use App\Models\User;
use App\Support\Phone;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class PhoneAndDateFormatTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Carbon::setTestNow(Carbon::parse('2026-11-19 09:00:00', config('app.timezone')));
        Barber::query()->update(['work_days' => [0, 1, 2, 3, 4, 5, 6]]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_phone_helper_formats_guatemalan_numbers(): void
    {
        $this->assertSame('+502 5555 0004', Phone::format('55550004'));
        $this->assertSame('+502 5555 0004', Phone::format('502 5555-0004'));
        $this->assertSame('+502 5555 0004', Phone::format('+502 5555 0004'));
        $this->assertNull(Phone::format(''));
        $this->assertSame('+50255550004', Phone::raw('5555 0004'));
        $this->assertFalse(Phone::isValid('555 0004'));
        $this->assertFalse(Phone::isValid('+1 305 555 0004'));
    }

    public function test_register_saves_phone_with_prefix_and_rejects_short_numbers(): void
    {
        $this->postJson('/api/auth/register', [
            'name' => 'Corto', 'email' => 'corto@example.com', 'phone' => '5555',
            'password' => 'secret-12345', 'password_confirmation' => 'secret-12345',
        ])->assertStatus(422)->assertJsonValidationErrors('phone');

        $this->postJson('/api/auth/register', [
            'name' => 'Bueno', 'email' => 'bueno@example.com', 'phone' => '5555-1234',
            'password' => 'secret-12345', 'password_confirmation' => 'secret-12345',
        ])->assertSuccessful();

        $this->assertSame('+502 5555 1234', User::where('email', 'bueno@example.com')->value('phone'));
    }

    public function test_booking_message_uses_day_month_year(): void
    {
        $this->bookAppointment([
            'service_id' => Service::where('slug', 'corte-clasico')->value('id'),
            'barber_id' => Barber::where('slug', 'diego-marroquin')->value('id'),
            'date' => '2026-11-20', 'start_time' => '10:00',
            'customer_name' => 'Ana', 'customer_phone' => '5555 1234',
        ])->assertCreated();

        $log = NotificationLog::where('type', 'appointment.created')->firstOrFail();
        $this->assertStringContainsString('20/11/2026', $log->body);
        $this->assertStringNotContainsString('2026-11-20', $log->body);
    }
}
