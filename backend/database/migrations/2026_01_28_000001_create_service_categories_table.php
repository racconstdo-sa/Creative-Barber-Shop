<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Las categorías de servicios dejan de ser fijas en el código (corte, barba,
     * extras) y se administran desde Admin > Servicios. Las que ya usaban los
     * servicios existentes se convierten en categorías editables.
     */
    private const LEGACY = [
        'corte' => ['Corte', 'Todo lo que se hace con tijera, máquina y navaja.'],
        'barba' => ['Barba', 'Perfilado, toalla caliente y aceite.'],
        'extras' => ['Extras', 'Color, diseños y planes para los constantes.'],
    ];

    public function up(): void
    {
        Schema::create('service_categories', function (Blueprint $table) {
            $table->id();
            $table->string('slug', 90)->unique();
            $table->string('name', 80);
            $table->string('description', 300)->nullable();
            $table->unsignedInteger('sort')->default(0);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::table('services', function (Blueprint $table) {
            $table->foreignId('service_category_id')->nullable()->after('price_cents')
                ->constrained('service_categories')->nullOnDelete();
        });

        $used = DB::table('services')->whereNotNull('category')->distinct()->pluck('category')->all();
        $sort = 0;
        foreach (array_keys(self::LEGACY) as $legacy) {
            if (! in_array($legacy, $used, true)) {
                continue;
            }
            [$name, $description] = self::LEGACY[$legacy];
            $id = DB::table('service_categories')->insertGetId([
                'slug' => $legacy,
                'name' => $name,
                'description' => $description,
                'sort' => ++$sort,
                'is_active' => true,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            DB::table('services')->where('category', $legacy)->update(['service_category_id' => $id]);
        }

        Schema::table('services', function (Blueprint $table) {
            $table->dropColumn('category');
        });
    }

    public function down(): void
    {
        Schema::table('services', function (Blueprint $table) {
            $table->string('category', 30)->default('corte');
        });

        foreach (DB::table('service_categories')->get(['id', 'slug']) as $category) {
            if (array_key_exists($category->slug, self::LEGACY)) {
                DB::table('services')->where('service_category_id', $category->id)->update(['category' => $category->slug]);
            }
        }

        Schema::table('services', function (Blueprint $table) {
            $table->dropConstrainedForeignId('service_category_id');
        });
        Schema::dropIfExists('service_categories');
    }
};
