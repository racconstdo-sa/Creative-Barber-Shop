<?php

use Illuminate\Support\Facades\Schedule;

// Recordatorio diario: cancelar citas pendientes de días anteriores.
Schedule::command('app:close-stale-appointments')->dailyAt('23:30');
// Recordatorios operativos para citas de mañana (se registran en notification_logs).
Schedule::command('app:send-appointment-reminders')->dailyAt('10:00');
// Canjes de puntos pendientes que pasaron su fecha de vencimiento.
Schedule::command('app:expire-redemptions')->dailyAt('00:15');
// "Ya te toca": invita a volver a los N días del último corte (Admin > Configuración).
Schedule::command('app:send-comeback-reminders')->dailyAt('11:00');
// Copia de seguridad diaria de la base y las fotos (se conservan BACKUP_KEEP_DAYS días).
Schedule::command('app:backup')->dailyAt('03:00')->withoutOverlapping();
// Lista de espera de días que ya pasaron.
Schedule::command('app:expire-waitlist')->dailyAt('00:20');
// Reseñas: se pide unas horas después del corte (Admin > Configuración > Reglas de clientes).
Schedule::command('app:send-review-requests')->hourly();
// Turnos apartados con seña sin pagar (RECURRENTE_HOLD_MINUTES).
Schedule::command('app:expire-deposits')->everyFiveMinutes()->withoutOverlapping();
// Saludo de cumpleaños (y puntos de regalo si están configurados).
Schedule::command('app:send-birthday-greetings')->dailyAt('09:00');

// Borra las fotos subidas que ya no usa nada (reemplazadas o de registros borrados).
Schedule::command('app:clean-uploads')->weeklyOn(0, '04:00')->withoutOverlapping();
