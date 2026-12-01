<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Caja: cómo y cuánto pagó cada turno (más la propina), comisión de cada
     * barbero y cierres de caja diarios. La comisión se guarda en el turno al
     * cobrarlo, así cambiar el % del barbero no altera lo ya liquidado.
     */
    public function up(): void
    {
        Schema::table('appointments', function (Blueprint $table) {
            $table->string('payment_method', 20)->nullable()->after('price_cents');
            $table->unsignedInteger('paid_cents')->nullable()->after('payment_method');
            $table->unsignedInteger('tip_cents')->default(0)->after('paid_cents');
            $table->unsignedTinyInteger('commission_percent')->nullable()->after('tip_cents');
            $table->timestamp('paid_at')->nullable()->after('commission_percent');
            $table->foreignId('paid_by')->nullable()->after('paid_at')->constrained('users')->nullOnDelete();
            $table->index(['paid_at']);
        });

        Schema::table('barbers', function (Blueprint $table) {
            $table->unsignedTinyInteger('commission_percent')->default(0)->after('end_time');
        });

        Schema::table('orders', function (Blueprint $table) {
            $table->string('payment_method', 20)->nullable()->after('total_cents');
            $table->timestamp('paid_at')->nullable()->after('payment_method');
        });

        Schema::create('cash_closings', function (Blueprint $table) {
            $table->id();
            $table->date('date');
            $table->foreignId('barber_id')->nullable()->constrained()->nullOnDelete();
            $table->integer('expected_cash_cents');
            $table->integer('counted_cash_cents');
            $table->integer('difference_cents');
            $table->json('totals')->nullable();
            $table->string('notes', 500)->nullable();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();
            $table->index(['date']);
        });

        // Permiso nuevo para recepción (las bases existentes ya tienen role_permissions).
        if (DB::table('role_permissions')->exists()) {
            DB::table('role_permissions')->insertOrIgnore([
                'role' => 'receptionist', 'permission' => 'cash.manage', 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
    }

    public function down(): void
    {
        DB::table('role_permissions')->where('permission', 'cash.manage')->delete();
        Schema::dropIfExists('cash_closings');
        Schema::table('orders', function (Blueprint $table) {
            $table->dropColumn(['payment_method', 'paid_at']);
        });
        Schema::table('barbers', function (Blueprint $table) {
            $table->dropColumn('commission_percent');
        });
        Schema::table('appointments', function (Blueprint $table) {
            $table->dropIndex(['paid_at']);
            $table->dropConstrainedForeignId('paid_by');
            $table->dropColumn(['payment_method', 'paid_cents', 'tip_cents', 'commission_percent', 'paid_at']);
        });
    }
};
