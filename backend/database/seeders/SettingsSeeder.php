<?php

namespace Database\Seeders;

use App\Models\Setting;
use Illuminate\Database\Seeder;

class SettingsSeeder extends Seeder
{
    public function run(): void
    {
        $defaults = [
            'name' => 'Creative Barber Shop',
            'short_name' => 'Creative',
            'legal_name' => 'Creative Barber Shop, S.A.',
            'tagline' => 'Corte limpio, actitud.',
            'script_accent' => 'sin excusas',
            'claim' => 'Un corte no te cambia la vida. Pero te cambia la semana.',
            'description' => 'Barbería en la Zona 4 de Ciudad de Guatemala. Cuatro barberos, una silla libre y un programa de puntos que sí sirve.',
            'phone' => '+502 2222 0909',
            'phone_raw' => '+50222220909',
            'whatsapp' => '50222220909',
            'email' => 'hola@creativebarbershop.test',
            'address' => '9 avenida y 12 calle, Local 3, Zona 4',
            'city' => 'Ciudad de Guatemala',
            'maps_url' => 'https://www.google.com/maps/search/?api=1&query=14.6260,-90.5180',
            'waze_url' => 'https://waze.com/ul?ll=14.6260,-90.5180&navigate=yes',
            'instagram' => 'https://www.instagram.com/creativebarbershop',
            'instagram_handle' => '@creativebarbershop',
            'price_from' => 'Q150',
            'code_prefix' => 'CB',
            'points_per_quetzal' => 1,
            'hours' => [
                ['label' => 'Lunes a viernes', 'value' => '10:00 – 19:00'],
                ['label' => 'Sábado', 'value' => '10:00 – 18:00'],
                ['label' => 'Domingo', 'value' => '10:00 – 14:00'],
            ],
            'hours_list' => [
                ['day' => 'Lunes', 'value' => '10:00–19:00'],
                ['day' => 'Martes', 'value' => '10:00–19:00'],
                ['day' => 'Miércoles', 'value' => '10:00–19:00'],
                ['day' => 'Jueves', 'value' => '10:00–19:00'],
                ['day' => 'Viernes', 'value' => '10:00–19:00'],
                ['day' => 'Sábado', 'value' => '10:00–18:00'],
                ['day' => 'Domingo', 'value' => '10:00–14:00'],
            ],
            'palette' => [
                'name' => 'Creative Barber Shop',
                'ink' => '#0C0C0D',
                'coal' => '#161617',
                'bone' => '#F2EEE6',
                'paper' => '#FAF8F2',
                'brass' => '#C6A664',
                'concrete' => '#8F8A80',
                'line' => '#2B2B2C',
            ],
        ];

        $defaults['home'] = Setting::homeDefaults();
        $defaults['pages'] = Setting::pagesDefaults();

        // Conserva lo que el administrador ya haya editado y agrega claves nuevas.
        Setting::saveSite(array_merge($defaults, Setting::site()));
    }
}
