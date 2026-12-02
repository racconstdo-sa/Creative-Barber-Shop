<?php

namespace Tests;

use App\Models\User;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;

abstract class TestCase extends BaseTestCase
{
    /**
     * Reserva en línea (POST /api/appointments). Reservar pide cuenta: si el test no tiene
     * sesión, reserva con un cliente nuevo y después vuelve a quedar sin sesión, para que
     * el resto del test siga actuando como invitado.
     */
    protected function bookAppointment(array $payload): TestResponse
    {
        if (auth('sanctum')->check()) {
            return $this->postJson('/api/appointments', $payload);
        }

        Sanctum::actingAs(User::create([
            'name' => $payload['customer_name'] ?? 'Cliente',
            'email' => 'cliente-'.Str::lower(Str::random(8)).'@example.com',
            'phone' => $payload['customer_phone'] ?? null,
            'password' => 'secret-12345',
            'role' => 'client',
        ]));

        $response = $this->postJson('/api/appointments', $payload);
        $this->app['auth']->forgetGuards();

        return $response;
    }
}
