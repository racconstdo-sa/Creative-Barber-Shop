<?php

namespace App\Console\Commands;

use App\Models\Appointment;
use Illuminate\Console\Command;

class CloseStaleAppointments extends Command
{
    protected $signature = 'app:close-stale-appointments';

    protected $description = 'Cierra como no asistidos los turnos viejos que quedaron pendientes (no cuentan como falta).';

    public function handle(): int
    {
        $updated = Appointment::booked()
            ->whereDate('date', '<', now()->toDateString())
            // auto_closed: el equipo no confirmó la falta (pudo olvidarse de validar
            // el QR), así que no cuenta para bloquear al cliente. Si de verdad no
            // vino, se confirma desde Admin > Citas.
            ->update(['status' => Appointment::STATUS_NO_SHOW, 'auto_closed' => true]);

        $this->info("Turnos cerrados: {$updated}");

        return self::SUCCESS;
    }
}
