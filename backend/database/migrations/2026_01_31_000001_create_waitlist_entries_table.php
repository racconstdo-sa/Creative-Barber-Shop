<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Lista de espera: clientes que quieren un día lleno y se avisan si se libera un lugar. */
    public function up(): void
    {
        Schema::create('waitlist_entries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('service_id')->constrained()->cascadeOnDelete();
            // null = cualquier barbero.
            $table->foreignId('barber_id')->nullable()->constrained()->cascadeOnDelete();
            $table->date('date');
            $table->time('time_from')->nullable();
            $table->time('time_to')->nullable();
            $table->string('customer_name', 120);
            $table->string('customer_phone', 30);
            $table->string('customer_email', 190)->nullable();
            $table->string('phone_key', 20)->nullable();
            $table->string('status', 20)->default('waiting'); // waiting | notified | expired | cancelled
            $table->timestamp('notified_at')->nullable();
            $table->timestamps();
            $table->index(['date', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('waitlist_entries');
    }
};
