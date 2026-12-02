<?php

use App\Models\Appointment;
use App\Models\User;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    /**
     * Reservas que el equipo cargó para un cliente quedaron a nombre del barbero/admin (y los
     * puntos iban para él). Las que todavía no acreditaron puntos se pasan a la cuenta del
     * cliente (por correo o teléfono) o quedan sin cuenta. Los puntos ya acreditados no se tocan.
     */
    public function up(): void
    {
        $staffIds = User::where('role', '!=', User::ROLE_CLIENT)->pluck('id');
        if ($staffIds->isEmpty()) {
            return;
        }

        Appointment::whereIn('user_id', $staffIds)
            ->where('points_awarded', 0)
            ->each(function (Appointment $appointment) {
                $client = User::clientFor($appointment->customer_email, $appointment->customer_phone);
                $appointment->forceFill(['user_id' => $client?->id])->saveQuietly();
            });
    }

    public function down(): void
    {
        // Sin vuelta atrás: no se guarda a quién estaba vinculado antes.
    }
};
