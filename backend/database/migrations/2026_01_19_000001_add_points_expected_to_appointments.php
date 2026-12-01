<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('appointments', function (Blueprint $table) {
            // Puntos acordados al reservar: no cambian si el admin ajusta el multiplicador después.
            $table->unsignedInteger('points_expected')->default(0)->after('points_awarded');
        });
    }

    public function down(): void
    {
        Schema::table('appointments', function (Blueprint $table) {
            $table->dropColumn('points_expected');
        });
    }
};
