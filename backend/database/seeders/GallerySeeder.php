<?php

namespace Database\Seeders;

use App\Models\GalleryItem;
use Illuminate\Database\Seeder;

class GallerySeeder extends Seeder
{
    public function run(): void
    {
        if (GalleryItem::exists()) {
            return;
        }

        $items = [
            ['image_url' => '/media/cutting.jpg', 'caption' => 'El primer corte del día', 'tag' => 'Studio'],
            ['image_url' => '/media/studio.jpg', 'caption' => 'La sala, media mañana', 'tag' => 'Studio'],
            ['image_url' => '/media/tools.jpg', 'caption' => 'Navaja, peine y paciencia', 'tag' => 'Detalle'],
            ['image_url' => '/media/chair.jpg', 'caption' => 'Silla 03, luz de tarde', 'tag' => 'Studio'],
            ['image_url' => '/media/beard.jpg', 'caption' => 'Toalla caliente', 'tag' => 'Barba'],
            ['image_url' => '/media/barber-detail.jpg', 'caption' => 'Acabado a navaja', 'tag' => 'Detalle'],
            ['image_url' => '/media/interior-detail.jpg', 'caption' => 'Lo que hay en la repisa', 'tag' => 'Detalle'],
            ['image_url' => '/media/facade.jpg', 'caption' => 'La puerta del shop', 'tag' => 'Studio'],
        ];

        foreach ($items as $index => $item) {
            GalleryItem::create($item + ['sort' => $index + 1, 'is_active' => true]);
        }
    }
}
