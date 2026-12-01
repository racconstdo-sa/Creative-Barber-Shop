<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // Configuración del sitio (nombre, contacto, textos): siempre, y sin
        // pisar lo que ya se editó desde el panel.
        $this->call(SettingsSeeder::class);

        // Todo lo demás es de demostración. Una base real arranca sin barberos,
        // servicios, productos ni cuentas: el admin se crea con
        // `php artisan app:create-admin` y el resto se carga desde el panel.
        if (! config('app.seed_demo')) {
            return;
        }

        $this->call([
            GallerySeeder::class,
            BarberSeeder::class,
            ServiceSeeder::class,
            ProductSeeder::class,
            RewardSeeder::class,
            UserSeeder::class,
            AppointmentSeeder::class,
        ]);
    }
}
