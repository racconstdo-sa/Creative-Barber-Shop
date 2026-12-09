<?php

namespace Database\Seeders;

use App\Models\Product;
use Illuminate\Database\Seeder;

class ProductSeeder extends Seeder
{
    public function run(): void
    {
        $products = [
            [
                'slug' => 'camiseta-nine-club',
                'name' => 'Camiseta Nine Club',
                'description' => 'Algodón pesado, corte holgado y el logo bordado al pecho. Blanca o negra.',
                'price_cents' => 18500,
                'image_url' => '/media/product-tee.jpg',
                'category' => 'merch',
                'stock' => 24,
                'sort' => 1,
            ],
            [
                'slug' => 'gorra-creative',
                'name' => 'Gorra Creative',
                'description' => 'Seis paneles, bordado en hilo dorado y cierre metálico. Talla única.',
                'price_cents' => 16500,
                'image_url' => '/media/product-cap.jpg',
                'category' => 'merch',
                'stock' => 18,
                'sort' => 2,
            ],
            [
                'slug' => 'pomada-mate',
                'name' => 'Pomada mate 99',
                'description' => 'Fijación fuerte, acabado mate y aroma a cedro. Hecha en Guatemala, 100 g.',
                'price_cents' => 12000,
                'image_url' => '/media/product-pomade.jpg',
                'category' => 'cuidado',
                'stock' => 40,
                'sort' => 3,
            ],
            [
                'slug' => 'aceite-barba',
                'name' => 'Aceite de barba',
                'description' => 'Jojoba, argán y una gota de menta. Suaviza y quita el picor del tercer día.',
                'price_cents' => 9500,
                'image_url' => '/media/product-oil.jpg',
                'category' => 'cuidado',
                'stock' => 32,
                'sort' => 4,
            ],
            [
                'slug' => 'kit-de-viaje',
                'name' => 'Kit de viaje',
                'description' => 'Peine de madera, cepillo de barba y pomada de 30 g en un estuche de lona.',
                'price_cents' => 24000,
                'image_url' => '/media/product-kit.jpg',
                'category' => 'cuidado',
                'stock' => 12,
                'sort' => 5,
            ],
        ];

        foreach ($products as $product) {
            // Punto de reorden por defecto: el aviso de stock bajo salta antes de agotarse.
            Product::updateOrCreate(['slug' => $product['slug']], $product + ['is_active' => true, 'reorder_point' => 5]);
        }
    }
}
