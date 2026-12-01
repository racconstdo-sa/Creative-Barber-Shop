<?php

use App\Models\Setting;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    /**
     * Los textos y fotos del sitio (página principal y encabezados de las demás
     * páginas) pasan del código a la configuración. Se cargan los que se veían
     * hasta ahora para que el sitio no quede en blanco; desde ahí se editan en
     * Admin > Marca y contacto.
     */
    public function up(): void
    {
        $site = Setting::site();
        if ($site === []) {
            // Base vacía: el seeder carga todo.
            return;
        }

        $changed = false;
        if (! isset($site['home'])) {
            $site['home'] = Setting::homeDefaults();
            $changed = true;
        }
        if (! isset($site['pages'])) {
            $site['pages'] = Setting::pagesDefaults();
            $changed = true;
        }

        if ($changed) {
            Setting::saveSite($site);
        }
    }

    public function down(): void
    {
        $site = Setting::site();
        unset($site['home'], $site['pages']);
        Setting::saveSite($site);
    }
};
