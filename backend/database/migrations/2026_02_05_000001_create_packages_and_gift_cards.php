<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Paquetes que ofrece el local (p. ej. 4 cortes por Q500, válidos 60 días).
        Schema::create('packages', function (Blueprint $table) {
            $table->id();
            $table->string('name', 90);
            $table->string('description', 300)->nullable();
            $table->foreignId('service_id')->nullable()->constrained()->nullOnDelete(); // null = cualquier servicio
            $table->unsignedSmallInteger('sessions');
            $table->unsignedInteger('price_cents');
            $table->unsignedSmallInteger('validity_days')->default(90);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        // Paquete vendido a un cliente.
        Schema::create('customer_packages', function (Blueprint $table) {
            $table->id();
            $table->string('code', 20)->unique();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('package_id')->nullable()->constrained()->nullOnDelete();
            $table->string('name', 90);
            $table->foreignId('service_id')->nullable()->constrained()->nullOnDelete();
            $table->unsignedSmallInteger('sessions_total');
            $table->unsignedSmallInteger('sessions_used')->default(0);
            $table->unsignedInteger('price_paid_cents');
            $table->string('payment_method', 20);
            $table->timestamp('expires_at')->nullable();
            $table->foreignId('sold_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('gift_cards', function (Blueprint $table) {
            $table->id();
            $table->string('code', 20)->unique();
            $table->unsignedInteger('initial_cents');
            $table->unsignedInteger('balance_cents');
            $table->string('purchaser_name', 120)->nullable();
            $table->string('recipient_name', 120)->nullable();
            $table->string('message', 300)->nullable();
            $table->string('payment_method', 20);
            $table->timestamp('expires_at')->nullable();
            $table->foreignId('sold_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::table('appointments', function (Blueprint $table) {
            $table->foreignId('customer_package_id')->nullable()->after('paid_by')->constrained()->nullOnDelete();
            $table->foreignId('gift_card_id')->nullable()->after('customer_package_id')->constrained()->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('appointments', function (Blueprint $table) {
            $table->dropConstrainedForeignId('gift_card_id');
            $table->dropConstrainedForeignId('customer_package_id');
        });
        Schema::dropIfExists('gift_cards');
        Schema::dropIfExists('customer_packages');
        Schema::dropIfExists('packages');
    }
};
