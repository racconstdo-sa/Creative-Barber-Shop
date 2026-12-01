<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * El panel /barber ahora se protege con el permiso `barber.panel` en vez del rol.
     * Las bases existentes ya tienen role_permissions sembrado, así que se agrega
     * el permiso a recepción para que pueda validar turnos y canjes.
     */
    public function up(): void
    {
        $now = now();
        DB::table('role_permissions')->insertOrIgnore([
            'role' => 'receptionist',
            'permission' => 'barber.panel',
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    public function down(): void
    {
        DB::table('role_permissions')
            ->where('role', 'receptionist')
            ->where('permission', 'barber.panel')
            ->delete();
    }
};
