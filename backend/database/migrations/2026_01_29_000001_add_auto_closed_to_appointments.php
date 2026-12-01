<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Distingue las faltas que marca el equipo de los turnos que el sistema cierra
     * solo por quedar pendientes (app:close-stale-appointments). Solo las primeras
     * cuentan para bloquear la reserva en línea.
     */
    public function up(): void
    {
        Schema::table('appointments', function (Blueprint $table) {
            $table->boolean('auto_closed')->default(false)->after('status');
        });
    }

    public function down(): void
    {
        Schema::table('appointments', function (Blueprint $table) {
            $table->dropColumn('auto_closed');
        });
    }
};
