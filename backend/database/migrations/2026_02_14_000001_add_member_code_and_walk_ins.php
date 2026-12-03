<?php

use App\Models\User;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * QR de cliente (identificación fija de cada cliente) y turnos "sin cita": el cliente llega,
     * se atiende y el barbero escanea su QR para registrar el servicio y sumarle los puntos.
     */
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('member_code', 20)->nullable()->unique()->after('role');
        });
        Schema::table('appointments', function (Blueprint $table) {
            $table->boolean('walk_in')->default(false)->after('status');
        });

        User::where('role', User::ROLE_CLIENT)->whereNull('member_code')->each(function (User $user) {
            $user->forceFill(['member_code' => User::newMemberCode()])->saveQuietly();
        });
    }

    public function down(): void
    {
        Schema::table('appointments', function (Blueprint $table) {
            $table->dropColumn('walk_in');
        });
        Schema::table('users', function (Blueprint $table) {
            $table->dropUnique(['member_code']);
            $table->dropColumn('member_code');
        });
    }
};
