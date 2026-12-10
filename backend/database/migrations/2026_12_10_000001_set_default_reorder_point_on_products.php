<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Los productos cargados antes tenían punto de reorden 0: el aviso de stock bajo recién
 * saltaba cuando ya estaban agotados. Se les pone 3 (el mismo valor con el que arranca un
 * producto nuevo). Los que ya tenían un mínimo propio no se tocan.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('products')->where('reorder_point', 0)->update(['reorder_point' => 3]);
    }

    public function down(): void
    {
        // No se puede saber cuáles estaban en 0 a propósito: se deja como está.
    }
};
