<?php

namespace Database\Seeders;

use App\Models\Service;
use App\Models\ServiceCategory;
use Illuminate\Database\Seeder;

/**
 * Servicios de demostración (solo con SEED_DEMO=true o en los tests; ver DatabaseSeeder).
 */
class ServiceSeeder extends Seeder
{
    public function run(): void
    {
        $services = [
            [
                'slug' => 'corte-clasico',
                'name' => 'Corte clásico',
                'description' => 'Tijera y máquina, línea limpia y acabado a navaja. Incluye asesoría de estilo y lavado.',
                'duration_min' => 45,
                'price_cents' => 15000,
                'category' => 'corte',
                'is_featured' => true,
                'sort' => 1,
            ],
            [
                'slug' => 'fade-degradado',
                'name' => 'Fade / degradado',
                'description' => 'Degradado a máquina con transición a tijera. Desde el skin fade hasta el low fade.',
                'duration_min' => 45,
                'price_cents' => 16000,
                'category' => 'corte',
                'is_featured' => false,
                'sort' => 2,
            ],
            [
                'slug' => 'corte-barba',
                'name' => 'Corte y barba',
                'description' => 'El combo de la casa: corte completo más perfilado y arreglo de barba con toalla caliente.',
                'duration_min' => 60,
                'price_cents' => 20000,
                'category' => 'corte',
                'is_featured' => true,
                'sort' => 3,
            ],
            [
                'slug' => 'corte-barba-vapor',
                'name' => 'Corte + barba con vapor y mascarilla',
                'description' => 'Todo lo del combo, más vapor, mascarilla negra y masaje facial. Salís nuevo.',
                'duration_min' => 75,
                'price_cents' => 26000,
                'category' => 'corte',
                'is_featured' => true,
                'sort' => 4,
            ],
            [
                'slug' => 'perfilado-barba',
                'name' => 'Perfilado de barba',
                'description' => 'Diseño y recorte de barba, cuello a navaja y aceite para terminar.',
                'duration_min' => 30,
                'price_cents' => 9000,
                'category' => 'barba',
                'is_featured' => false,
                'sort' => 5,
            ],
            [
                'slug' => 'afeitado-navaja',
                'name' => 'Afeitado a navaja',
                'description' => 'Afeitado tradicional con espuma caliente, navaja y bálsamo frío. El ritual completo.',
                'duration_min' => 40,
                'price_cents' => 12000,
                'category' => 'barba',
                'is_featured' => false,
                'sort' => 6,
            ],
            [
                'slug' => 'corte-nino',
                'name' => 'Corte para niños',
                'description' => 'Hasta 12 años. Paciencia, dibujos en la máquina si quiere y un dulce al final.',
                'duration_min' => 30,
                'price_cents' => 10000,
                'category' => 'corte',
                'is_featured' => false,
                'sort' => 7,
            ],
            [
                'slug' => 'coloracion',
                'name' => 'Coloración y camuflaje de canas',
                'description' => 'Tono a medida para disimular canas o cambiar el look. Incluye diagnóstico de color.',
                'duration_min' => 90,
                'price_cents' => 35000,
                'category' => 'extras',
                'is_featured' => false,
                'sort' => 8,
            ],
            [
                'slug' => 'diseno-lineas',
                'name' => 'Diseño de líneas y freestyle',
                'description' => 'Líneas a navaja, dibujos y detalles. Traé la idea o la buscamos juntos.',
                'duration_min' => 30,
                'price_cents' => 11000,
                'category' => 'extras',
                'is_featured' => false,
                'sort' => 9,
            ],
            [
                'slug' => 'plan-mensual',
                'name' => 'Plan mensual · 4 cortes',
                'description' => 'Cuatro cortes al mes con el barbero que elijás, hora fija y prioridad de agenda.',
                'duration_min' => 60,
                'price_cents' => 50000,
                'category' => 'extras',
                'is_featured' => false,
                'sort' => 10,
            ],
        ];

        $categories = [
            'corte' => ['Corte', 'Todo lo que se hace con tijera, máquina y navaja.', 1],
            'barba' => ['Barba', 'Perfilado, toalla caliente y aceite.', 2],
            'extras' => ['Extras', 'Color, diseños y planes para los constantes.', 3],
        ];
        $ids = [];
        foreach ($categories as $slug => [$name, $description, $sort]) {
            $ids[$slug] = ServiceCategory::updateOrCreate(
                ['slug' => $slug],
                ['name' => $name, 'description' => $description, 'sort' => $sort, 'is_active' => true],
            )->id;
        }

        foreach ($services as $service) {
            $category = $service['category'];
            unset($service['category']);
            Service::updateOrCreate(
                ['slug' => $service['slug']],
                $service + ['is_active' => true, 'service_category_id' => $ids[$category]],
            );
        }
    }
}
