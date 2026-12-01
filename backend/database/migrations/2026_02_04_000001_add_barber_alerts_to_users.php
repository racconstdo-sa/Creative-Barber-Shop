<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            // Barberos: aviso de turnos nuevos, cancelados o movidos (se apaga desde /panel).
            $table->boolean('barber_alerts')->default(true)->after('comeback_reminders');
            // Cumpleaños del cliente (opcional, en Mi cuenta).
            $table->date('birthday')->nullable()->after('phone');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['barber_alerts', 'birthday']);
        });
    }
};
