<?php

use App\Support\Phone;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Deja los teléfonos ya guardados como "+502 XXXX XXXX".
 * Solo toca los que tienen 8 dígitos (con o sin 502); los demás quedan igual.
 */
return new class extends Migration
{
    private const COLUMNS = [
        'users' => 'phone',
        'appointments' => 'customer_phone',
        'orders' => 'customer_phone',
        'waitlist_entries' => 'customer_phone',
    ];

    public function up(): void
    {
        foreach (self::COLUMNS as $table => $column) {
            if (! Schema::hasTable($table) || ! Schema::hasColumn($table, $column)) {
                continue;
            }
            DB::table($table)->whereNotNull($column)->orderBy('id')->select(['id', $column])
                ->chunkById(500, function ($rows) use ($table, $column) {
                    foreach ($rows as $row) {
                        $formatted = Phone::format($row->{$column});
                        if ($formatted !== null && $formatted !== $row->{$column} && Phone::isValid($row->{$column})) {
                            DB::table($table)->where('id', $row->id)->update([$column => $formatted]);
                        }
                    }
                });
        }
    }

    public function down(): void
    {
        // Solo cambia el formato; no hay nada que deshacer.
    }
};
