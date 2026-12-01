<?php

namespace Database\Seeders;

use App\Models\Reward;
use Illuminate\Database\Seeder;

class RewardSeeder extends Seeder
{
    public function run(): void
    {
        $rewards = [
            [
                'slug' => 'corte-clasico-gratis',
                'name' => 'Corte clásico gratis',
                'description' => 'Un corte completo de la carta, con el barbero que elijás. Válido por 30 días.',
                'points_cost' => 900,
                'stock' => null,
                'sort' => 1,
            ],
            [
                'slug' => 'perfilado-barba-gratis',
                'name' => 'Perfilado de barba',
                'description' => 'Perfilado completo con toalla caliente y aceite.',
                'points_cost' => 600,
                'stock' => null,
                'sort' => 2,
            ],
            [
                'slug' => 'pomada-mate-gratis',
                'name' => 'Pomada mate 99 de regalo',
                'description' => 'Te llevás una pomada de 100 g al terminar tu corte.',
                'points_cost' => 700,
                'stock' => 10,
                'sort' => 3,
            ],
            [
                'slug' => 'combo-corte-barba',
                'name' => 'Corte + barba con vapor',
                'description' => 'El servicio completo con vapor y mascarilla, gratis.',
                'points_cost' => 1500,
                'stock' => null,
                'sort' => 4,
            ],
        ];

        foreach ($rewards as $reward) {
            Reward::updateOrCreate(['slug' => $reward['slug']], $reward + ['is_active' => true]);
        }
    }
}
