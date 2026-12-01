<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Seña en línea (Recurrente) para confirmar la reserva. */
    public function up(): void
    {
        Schema::table('appointments', function (Blueprint $table) {
            $table->unsignedInteger('deposit_cents')->default(0)->after('price_cents');
            $table->string('deposit_status', 20)->nullable()->after('deposit_cents'); // pending | paid | expired
            $table->string('deposit_checkout_id', 64)->nullable()->after('deposit_status')->index();
            $table->string('deposit_checkout_url', 500)->nullable()->after('deposit_checkout_id');
            $table->timestamp('deposit_paid_at')->nullable()->after('deposit_checkout_id');
        });
    }

    public function down(): void
    {
        Schema::table('appointments', function (Blueprint $table) {
            $table->dropIndex(['deposit_checkout_id']);
            $table->dropColumn(['deposit_cents', 'deposit_status', 'deposit_checkout_id', 'deposit_checkout_url', 'deposit_paid_at']);
        });
    }
};
