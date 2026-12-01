<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Verificación de correo: las cuentas que ya existían quedan verificadas
        // para no bloquearles el canje de puntos de golpe.
        DB::table('users')->whereNull('email_verified_at')->update(['email_verified_at' => now()]);

        Schema::table('users', function (Blueprint $table) {
            // Recordatorio "ya te toca" (el cliente lo puede apagar en Mi cuenta).
            $table->boolean('comeback_reminders')->default(true)->after('google_id');
        });

        Schema::table('appointments', function (Blueprint $table) {
            // Teléfono normalizado (últimos 8 dígitos) para contar faltas de invitados.
            $table->string('phone_key', 20)->nullable()->after('customer_phone')->index();
        });

        DB::table('appointments')->select(['id', 'customer_phone'])->orderBy('id')->chunkById(500, function ($rows) {
            foreach ($rows as $row) {
                $digits = preg_replace('/\D+/', '', (string) $row->customer_phone);
                $key = $digits === '' ? null : (strlen($digits) > 8 ? substr($digits, -8) : $digits);
                DB::table('appointments')->where('id', $row->id)->update(['phone_key' => $key]);
            }
        });
    }

    public function down(): void
    {
        Schema::table('appointments', function (Blueprint $table) {
            $table->dropIndex(['phone_key']);
            $table->dropColumn('phone_key');
        });
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('comeback_reminders');
        });
    }
};
