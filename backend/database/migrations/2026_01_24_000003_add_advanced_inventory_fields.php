<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->string('sku', 60)->nullable()->unique()->after('slug');
            $table->string('supplier', 120)->nullable()->after('category');
            $table->unsignedInteger('cost_cents')->default(0)->after('price_cents');
            $table->unsignedInteger('reorder_point')->default(0)->after('stock');
        });

        Schema::table('inventory_movements', function (Blueprint $table) {
            $table->unsignedInteger('unit_cost_cents')->nullable()->after('quantity');
            $table->string('reason', 60)->nullable()->after('type');
        });
    }

    public function down(): void
    {
        Schema::table('inventory_movements', function (Blueprint $table) {
            $table->dropColumn(['unit_cost_cents', 'reason']);
        });
        Schema::table('products', function (Blueprint $table) {
            $table->dropUnique(['sku']);
            $table->dropColumn(['sku', 'supplier', 'cost_cents', 'reorder_point']);
        });
    }
};
