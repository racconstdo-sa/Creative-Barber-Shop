<?php

namespace Database\Seeders;

use App\Models\Barber;
use Illuminate\Database\Seeder;

class BarberSeeder extends Seeder
{
    public function run(): void
    {
        $barbers = [
            [
                'slug' => 'diego-marroquin',
                'name' => 'Diego Marroquín',
                'title' => 'Fundador · tijera y fade',
                'bio' => 'Abrió Creative Barber Shop en 2018 con una silla, un espejo y una idea fija: que salir del studio se sienta como estrenar algo. Corta a tijera, sin apuro, y te explica qué te está haciendo.',
                'photo_url' => '/media/barber-diego.jpg',
                'instagram' => '@diegomarroquin',
                'work_days' => [2, 3, 4, 5, 6],
                'start_time' => '10:00:00',
                'end_time' => '19:00:00',
                'sort' => 1,
            ],
            [
                'slug' => 'sofia-aguilar',
                'name' => 'Sofía Aguilar',
                'title' => 'Barbera · texturas y rizos',
                'bio' => 'Especialista en cabello ondulado y rizado. Si tu pelo hace lo que quiere, ella lo convence de hacer lo que vos querés. También es la mano firme detrás de los degradados más limpios del local.',
                'photo_url' => '/media/barber-sofia.jpg',
                'instagram' => '@sofiabarber',
                'work_days' => [0, 1, 2, 3, 4, 5],
                'start_time' => '10:00:00',
                'end_time' => '18:00:00',
                'sort' => 2,
            ],
            [
                'slug' => 'kevin-ordonez',
                'name' => 'Kevin Ordóñez',
                'title' => 'Barbero · fades y diseños',
                'bio' => 'El de las líneas imposibles. Si traés una foto de internet, Kevin la mejora. Trabaja con máquina y navaja, y tiene paciencia infinita con los que nunca se deciden.',
                'photo_url' => '/media/barber-kevin.jpg',
                'instagram' => '@kevinfades',
                'work_days' => [1, 2, 3, 4, 5, 6],
                'start_time' => '11:00:00',
                'end_time' => '20:00:00',
                'sort' => 3,
            ],
            [
                'slug' => 'ana-lucia-paz',
                'name' => 'Ana Lucía Paz',
                'title' => 'Barbera · color y barba',
                'bio' => 'Coloración, camuflaje de canas y perfilado de barba. Estudió en Ciudad de México y volvió con una obsesión por los tonos que no se notan pero se ven bien.',
                'photo_url' => '/media/barber-ana.jpg',
                'instagram' => '@analupaz',
                'work_days' => [1, 2, 3, 4, 5, 6],
                'start_time' => '10:00:00',
                'end_time' => '19:00:00',
                'sort' => 4,
            ],
        ];

        foreach ($barbers as $barber) {
            Barber::updateOrCreate(['slug' => $barber['slug']], $barber + ['is_active' => true]);
        }
    }
}
