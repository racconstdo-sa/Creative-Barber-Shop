<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('barbers', function (Blueprint $table) {
            $table->id();
            $table->string('slug')->unique();
            $table->string('name');
            $table->string('title')->default('Barbero · Casa Nueve');
            $table->text('bio')->nullable();
            $table->string('photo_url')->nullable();
            $table->string('instagram')->nullable();
            $table->json('work_days')->nullable(); // 0 = domingo
            $table->time('start_time')->default('10:00:00');
            $table->time('end_time')->default('19:00:00');
            $table->boolean('is_active')->default(true);
            $table->unsignedSmallInteger('sort')->default(0);
            $table->timestamps();
        });

        Schema::table('users', function (Blueprint $table) {
            $table->foreign('barber_id')->references('id')->on('barbers')->nullOnDelete();
        });

        Schema::create('services', function (Blueprint $table) {
            $table->id();
            $table->string('slug')->unique();
            $table->string('name');
            $table->text('description')->nullable();
            $table->unsignedSmallInteger('duration_min')->default(45);
            $table->unsignedInteger('price_cents')->default(0);
            $table->string('category', 30)->default('corte'); // corte | barba | extras
            $table->boolean('is_featured')->default(false);
            $table->boolean('is_active')->default(true);
            $table->unsignedSmallInteger('sort')->default(0);
            $table->timestamps();
        });

        Schema::create('products', function (Blueprint $table) {
            $table->id();
            $table->string('slug')->unique();
            $table->string('name');
            $table->text('description')->nullable();
            $table->unsignedInteger('price_cents')->default(0);
            $table->string('image_url')->nullable();
            $table->string('category', 40)->default('merch');
            $table->unsignedInteger('stock')->default(0);
            $table->boolean('is_active')->default(true);
            $table->unsignedSmallInteger('sort')->default(0);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropForeign(['barber_id']);
        });

        Schema::dropIfExists('products');
        Schema::dropIfExists('services');
        Schema::dropIfExists('barbers');
    }
};
