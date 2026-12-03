<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Quién aplicó el canje (usuario que escaneó y barbero que entregó el premio). */
    public function up(): void
    {
        Schema::table('redemptions', function (Blueprint $table) {
            $table->foreignId('used_by')->nullable()->after('used_at')->constrained('users')->nullOnDelete();
            $table->foreignId('barber_id')->nullable()->after('used_by')->constrained()->nullOnDelete();
            $table->index('used_at');
        });
    }

    public function down(): void
    {
        Schema::table('redemptions', function (Blueprint $table) {
            $table->dropIndex(['used_at']);
            $table->dropConstrainedForeignId('barber_id');
            $table->dropConstrainedForeignId('used_by');
        });
    }
};
