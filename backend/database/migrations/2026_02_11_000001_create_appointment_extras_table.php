<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Servicios que el cliente agrega ya en la silla (autorizados por el barbero).
     * appointments.price_cents queda con el total (servicio + extras): caja, comisiones y
     * reportes lo toman de ahí. Acá se guarda el detalle, con nombre y precio del momento.
     */
    public function up(): void
    {
        Schema::create('appointment_extras', function (Blueprint $table) {
            $table->id();
            $table->foreignId('appointment_id')->constrained()->cascadeOnDelete();
            $table->foreignId('service_id')->nullable()->constrained()->nullOnDelete();
            $table->string('name');
            $table->unsignedInteger('price_cents');
            $table->unsignedSmallInteger('duration_min')->default(0);
            $table->foreignId('added_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('appointment_extras');
    }
};
