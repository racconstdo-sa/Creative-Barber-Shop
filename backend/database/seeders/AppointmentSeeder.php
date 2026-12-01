<?php

namespace Database\Seeders;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\LoyaltyTransaction;
use App\Models\Service;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;

class AppointmentSeeder extends Seeder
{
    private const DEMO_NOTE = 'Turno de demostración · validá el QR desde /panel';

    private const PAST_NOTE = 'Corte de la semana pasada · demo';

    private const WELCOME_NOTE = 'Bienvenida al club · puntos de demostración';

    public function run(): void
    {
        $cliente = User::where('email', 'cliente@creativebarbershop.test')->first();
        $diego = Barber::where('slug', 'diego-marroquin')->first();
        $sofia = Barber::where('slug', 'sofia-aguilar')->first();
        $corte = Service::where('slug', 'corte-clasico')->first();
        $combo = Service::where('slug', 'corte-barba')->first();

        // Sin los servicios de demostración no hay turnos de ejemplo que crear.
        if (! $corte || ! $combo) {
            return;
        }

        if (! $cliente || ! $diego || ! $sofia || ! $corte || ! $combo) {
            return;
        }

        $today = Carbon::today();

        // Turno de hoy para probar el QR y el panel del barbero. Se reutiliza
        // el mismo registro (por la nota) para que reiniciar no llene la agenda.
        Appointment::where('notes', self::DEMO_NOTE)
            ->whereDate('date', '!=', $today->toDateString())
            ->get()
            ->each(function (Appointment $appointment) {
                LoyaltyTransaction::where('appointment_id', $appointment->id)->delete();
                $appointment->delete();
            });

        $todayAppointment = Appointment::updateOrCreate(
            ['notes' => self::DEMO_NOTE],
            [
                'user_id' => $cliente->id,
                'service_id' => $combo->id,
                'barber_id' => $sofia->id,
                'customer_name' => $cliente->name,
                'customer_phone' => $cliente->phone,
                'customer_email' => $cliente->email,
                'date' => $today->toDateString(),
                'start_time' => '17:00:00',
                'end_time' => '18:00:00',
                'price_cents' => $combo->price_cents,
                'status' => Appointment::STATUS_CONFIRMED,
                'checked_in_at' => null,
                'points_awarded' => 0,
            ]
        );

        // Un corte ya completado, con sus puntos acreditados.
        $past = Appointment::updateOrCreate(
            ['notes' => self::PAST_NOTE],
            [
                'user_id' => $cliente->id,
                'service_id' => $corte->id,
                'barber_id' => $diego->id,
                'customer_name' => $cliente->name,
                'customer_phone' => $cliente->phone,
                'customer_email' => $cliente->email,
                'date' => $today->copy()->subWeek()->toDateString(),
                'start_time' => '11:00:00',
                'end_time' => '11:45:00',
                'price_cents' => $corte->price_cents,
                'status' => Appointment::STATUS_COMPLETED,
                'checked_in_at' => $today->copy()->subWeek()->setTime(11, 50),
                'points_awarded' => intdiv($corte->price_cents, 100),
            ]
        );

        if ($past->points_awarded > 0) {
            LoyaltyTransaction::firstOrCreate(
                ['appointment_id' => $past->id],
                [
                    'user_id' => $cliente->id,
                    'points' => $past->points_awarded,
                    'reason' => 'Corte completado · '.$corte->name,
                ]
            );
        }

        // Saldo de bienvenida para que el programa de puntos se pueda probar
        // de una vez: alcanza para dos premios chicos, no para el más caro.
        LoyaltyTransaction::firstOrCreate(
            ['user_id' => $cliente->id, 'reason' => self::WELCOME_NOTE],
            ['points' => 1050]
        );

        // Si el turno demo se completó en una prueba anterior, lo dejamos listo
        // para volver a validar el QR al reiniciar los contenedores.
        if ($todayAppointment->status === Appointment::STATUS_COMPLETED) {
            $todayAppointment->update([
                'status' => Appointment::STATUS_CONFIRMED,
                'checked_in_at' => null,
                'points_awarded' => 0,
            ]);
            LoyaltyTransaction::where('appointment_id', $todayAppointment->id)->delete();
        }
    }
}
