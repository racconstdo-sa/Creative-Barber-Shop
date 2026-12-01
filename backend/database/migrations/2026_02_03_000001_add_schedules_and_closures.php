<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * - barbers.schedule: horario por día de la semana con descansos fijos
     *   ({"1": {"start": "10:00", "end": "19:00", "breaks": [{"start": "13:00", "end": "14:00"}]}, "0": null}).
     *   Si es null se usa el horario simple de antes (work_days + start_time/end_time).
     * - closures: días en que cierra todo el local (feriados, inventario…).
     */
    public function up(): void
    {
        Schema::table('barbers', function (Blueprint $table) {
            $table->json('schedule')->nullable()->after('end_time');
        });

        Schema::create('closures', function (Blueprint $table) {
            $table->id();
            $table->date('date')->unique();
            $table->string('reason', 160)->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('closures');
        Schema::table('barbers', function (Blueprint $table) {
            $table->dropColumn('schedule');
        });
    }
};
