<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Compras a proveedores: la única vía para sumar stock a la tienda.
        Schema::create('purchases', function (Blueprint $table) {
            $table->id();
            $table->string('document_number', 60);
            $table->string('supplier', 120)->nullable();
            $table->date('purchased_at');
            $table->string('document_path', 255)->nullable();
            $table->string('document_name', 190)->nullable();
            $table->unsignedInteger('total_cost_cents')->default(0);
            $table->string('note', 500)->nullable();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();

            $table->index('purchased_at');
            $table->index('document_number');
        });

        Schema::create('purchase_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('purchase_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_id')->constrained()->restrictOnDelete();
            $table->unsignedInteger('quantity');
            $table->unsignedInteger('unit_cost_cents')->default(0);
            $table->unsignedInteger('line_total_cents')->default(0);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('purchase_items');
        Schema::dropIfExists('purchases');
    }
};
