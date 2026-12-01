<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            // Baja de mensajes promocionales (campañas). Los avisos de turnos siguen llegando.
            $table->boolean('marketing_opt_out')->default(false)->after('barber_alerts');
        });

        Schema::create('campaigns', function (Blueprint $table) {
            $table->id();
            $table->string('name', 120);
            $table->json('segment');
            $table->text('message');
            $table->unsignedInteger('recipients')->default(0);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('campaigns');
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('marketing_opt_out');
        });
    }
};
