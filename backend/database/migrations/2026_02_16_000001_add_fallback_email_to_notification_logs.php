<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    // Correo del cliente para mandar el aviso por ahí si el WhatsApp no está vinculado
    // o el número no tiene WhatsApp.
    public function up(): void
    {
        Schema::table('notification_logs', function (Blueprint $table) {
            $table->string('fallback_email')->nullable()->after('recipient');
        });
    }

    public function down(): void
    {
        Schema::table('notification_logs', function (Blueprint $table) {
            $table->dropColumn('fallback_email');
        });
    }
};
