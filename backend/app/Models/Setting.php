<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Setting extends Model
{
    protected $fillable = [
        'key',
        'value',
    ];

    protected function casts(): array
    {
        return [
            'value' => 'json',
        ];
    }

    public static function site(): array
    {
        return static::where('key', 'site')->first()?->value ?? [];
    }

    /**
     * Reglas de clientes editables desde Admin > Configuración.
     * - no_show_limit: faltas que bloquean la reserva en línea (0 = sin límite).
     * - no_show_window_days: ventana en días en la que se cuentan las faltas.
     * - comeback_days: días desde el último corte para el recordatorio "ya te toca" (0 = apagado).
     * - review_request_hours: horas después del corte para pedir la reseña (0 = apagado).
     * - birthday_points: puntos de regalo el día del cumpleaños (0 = solo el saludo).
     */
    public static function customerRules(): array
    {
        $defaults = ['no_show_limit' => 3, 'no_show_window_days' => 180, 'comeback_days' => 28, 'review_request_hours' => 2, 'birthday_points' => 0];
        $saved = static::site()['customer_rules'] ?? [];

        return array_map('intval', array_merge($defaults, is_array($saved) ? array_intersect_key($saved, $defaults) : []));
    }

    /**
     * Campos de texto de la página principal (Admin > Marca y contacto > Página principal).
     * Clave => largo máximo. Los textos aceptan tokens como {{name}} o {{price_from}}.
     */
    public const HOME_TEXT_FIELDS = [
        'hero_image' => 500,
        'hero_eyebrow' => 120,
        'hero_title' => 120,
        'hero_text' => 300,
        'hero_side_label' => 60,
        'studio_image' => 500,
        'studio_label' => 60,
        'studio_title' => 160,
        'studio_body' => 1000,
        'studio_badge_title' => 40,
        'studio_badge_text' => 80,
        'services_label' => 60,
        'services_title' => 160,
        'services_script' => 40,
        'services_description' => 400,
        'gallery_label' => 60,
        'gallery_title' => 160,
        'team_label' => 60,
        'team_title' => 160,
        'team_description' => 400,
        'shop_label' => 60,
        'shop_title' => 160,
        'shop_description' => 400,
        'location_label' => 60,
        'location_title' => 160,
        'location_note' => 300,
        'location_image' => 500,
        'location_script' => 40,
        'location_caption' => 120,
        'location_coords' => 60,
        'reviews_label' => 60,
        'reviews_title' => 160,
        'cta_label' => 60,
        'cta_title' => 120,
        'cta_script' => 40,
        'cta_watermark' => 20,
        'cta_note' => 300,
    ];

    /**
     * Contenido inicial de la página principal. Solo se usa para sembrar una base
     * nueva o completar una existente: desde ahí todo se edita en el panel.
     */
    /** Textos de los botones de la página principal (vacío = texto por defecto). */
    public const HOME_BUTTONS = [
        'hero_primary' => 'Reservar cita',
        'hero_secondary' => 'Ver cortes y precios',
        'studio' => 'Conocé al equipo',
        'services_primary' => 'Reservar',
        'services_secondary' => 'Ver todos los servicios',
        'gallery' => 'Ver el archivo',
        'team' => 'Conocé al equipo',
        'shop' => 'Ver todo',
        'cta' => 'Reservar mi corte',
    ];

    public static function homeDefaults(): array
    {
        return [
            'buttons' => self::HOME_BUTTONS,
            'hero_image' => '/media/hero.jpg',
            'hero_eyebrow' => 'Barbería · Zona 4 · {{city}}',
            'hero_title' => "Corte limpio,\nactitud.",
            'hero_text' => 'Cortes desde {{price_from}}. En línea elegís barbero, servicio y hora.',
            'hero_badges' => ['Abierto los 7 días', 'Cuatro barberos de casa', '{{address}}'],
            'hero_side_label' => 'Zona 4 — Guatemala',
            'marquee' => ['Abierto 7 días', 'Reservá en línea', 'Cortes desde {{price_from}}', 'Zona 4 · {{city}}', 'Puntos por cada corte'],
            'studio_image' => '/media/studio.jpg',
            'studio_label' => 'El studio',
            'studio_title' => "Invertí en tu pelo.\nLo usás todos los días.",
            'studio_body' => '{{name}} es una barbería de barrio en la 9 avenida: concreto, plantas, música baja y cuatro barberos que se toman tu corte tan en serio como vos tu semana. Venís, te sentás y salís siendo tu mejor versión.',
            'studio_badge_title' => 'desde 2018',
            'studio_badge_text' => 'misma esquina, misma obsesión',
            'studio_stats' => [
                ['value' => '07', 'label' => 'días a la semana', 'detail' => 'Lunes a domingo, con cita o sin cita.'],
                ['value' => '04', 'label' => 'barberos de casa', 'detail' => 'Cada uno con su especialidad y su silla.'],
                ['value' => 'Z4', 'label' => 'en la 9 avenida', 'detail' => 'Local propio, a dos cuadras del parque.'],
            ],
            'services_label' => 'La carta',
            'services_title' => "Lo que pedís\nal sentarte",
            'services_script' => 'sin vueltas',
            'services_description' => 'Precios claros, en quetzales y sin sorpresa al pagar. Todos los servicios incluyen asesoría de estilo y lavado.',
            'gallery_label' => 'Archivo · Vol. 01',
            'gallery_title' => 'El studio en película',
            'team_label' => 'Los barberos',
            'team_title' => 'Elegí tu silla',
            'team_description' => 'Cuatro estilos distintos, una misma obsesión por el detalle. Al reservar, elegís con quién.',
            'shop_label' => 'Tienda',
            'shop_title' => '{{short_name}}, puesto',
            'shop_description' => 'Lo que usa el equipo y lo que usamos en la silla. Se consigue en el studio o se pide acá y se recoge.',
            'location_label' => 'La dirección',
            'location_title' => "Nos vemos\nen el shop",
            'location_note' => '¿Sin cita? También te atendemos. Pero con reserva no hacés cola.',
            'location_image' => '/media/facade.jpg',
            'location_script' => 'el shop',
            'location_caption' => '9 av. y 12 calle · Zona 4',
            'location_coords' => '14.6260, -90.5180',
            'reviews_label' => 'Reseñas',
            'reviews_title' => 'Lo que dicen\nal levantarse',
            'cta_label' => 'Última llamada',
            'cta_title' => "Reservá\ntu silla",
            'cta_script' => 'hoy',
            'cta_watermark' => '{{short_name}}',
            'cta_note' => '{{points_per_quetzal}} punto(s) por quetzal · Canjeá premios en el studio · {{instagram_handle}}',
        ];
    }

    /** Páginas internas con encabezado editable (Admin > Marca y contacto > Páginas). */
    public const PAGE_HEROES = ['services', 'team', 'shop', 'gallery', 'contact', 'cart'];

    /**
     * Contenido inicial de las páginas internas: encabezados, foto de contacto,
     * indicaciones para llegar y pasos de la tienda.
     */
    public static function pagesDefaults(): array
    {
        return [
            'heroes' => [
                'services' => [
                    'eyebrow' => 'La carta · precios en quetzales',
                    'title' => 'Todo lo que',
                    'script' => 'se hace acá',
                    'description' => 'Precios claros, sin sorpresa al pagar. Todos los servicios incluyen asesoría de estilo, lavado y un café si lo querés.',
                    'image' => '/media/tools.jpg',
                ],
                'team' => [
                    'eyebrow' => 'Los barberos',
                    'title' => 'Cuatro sillas,',
                    'script' => 'cuatro estilos',
                    'description' => 'No hay un corte de la casa. Hay cuatro maneras de entender el oficio y un barbero para cada una.',
                    'image' => '/media/barber-detail.jpg',
                ],
                'shop' => [
                    'eyebrow' => 'La tienda del studio',
                    'title' => '{{short_name}},',
                    'script' => 'puesto',
                    'description' => 'Lo que usamos en la silla y lo que usa el equipo. Sin tienda en línea complicada: pedís acá y lo recogés en el studio.',
                    'image' => '/media/interior-detail.jpg',
                ],
                'gallery' => [
                    'eyebrow' => 'Archivo · Vol. 01',
                    'title' => 'El studio',
                    'script' => 'en película',
                    'description' => 'Nada de renders: el local, la gente y la luz de la 9 avenida. Si querés ver cómo trabajamos antes de sentarte, acá está.',
                    'image' => '',
                ],
                'contact' => [
                    'eyebrow' => 'Visitanos',
                    'title' => 'Te esperamos',
                    'script' => 'en la cuatro',
                    'description' => 'Una puerta angosta, cuatro sillas y café de olla. Si es tu primera vez, llegá cinco minutos antes y te explicamos cómo funciona.',
                    'image' => '/media/facade.jpg',
                ],
                'cart' => [
                    'eyebrow' => 'Carrito · retiro en studio',
                    'title' => 'Lo que',
                    'script' => 'te llevás',
                    'description' => 'Sin envíos ni pasarela: pedís acá, te avisamos por WhatsApp y pagás al recoger en la 9 avenida.',
                    'image' => '/media/interior-detail.jpg',
                ],
            ],
            'contact_photo' => [
                'image' => '/media/street.jpg',
                'script' => 'el shop',
                'text' => 'Buscá el letrero en la pared. Si llegaste al parqueo, ya pasaste.',
            ],
            'contact_tips' => [
                ['title' => 'A pie o en carro', 'text' => 'Sobre la 9 avenida, a tres cuadras del Centro Cívico. Hay parqueo en la calle y un estacionamiento privado a media cuadra.'],
                ['title' => 'En Transmetro', 'text' => 'Estación Plaza Barrios, salida norte. Caminás diez minutos y llegás a la puerta.'],
                ['title' => 'Si venís tarde', 'text' => 'Escribinos por WhatsApp. Si hay silla libre te esperamos; si no, te damos el siguiente turno.'],
            ],
            'shop_steps' => [
                ['title' => 'Pedís acá', 'text' => 'Elegís producto y cantidad. Te llevamos el control del stock.'],
                ['title' => 'Lo preparamos', 'text' => 'Te escribimos por WhatsApp cuando esté listo para recoger.'],
                ['title' => 'Lo recogés', 'text' => 'En la 9 avenida, en horario del studio. Pagás al retirar.'],
            ],
            'gallery_footer' => 'Vol. 01 · {{photos}} fotos · Zona 4, {{city}}',
            'booking_title' => 'Nos vemos',
            'booking_script' => 'en el shop',
        ];
    }

    /**
     * Prefijo de los códigos de turnos (XX-ABC123), canjes (XX-R-…) y pedidos (XX-P-…).
     * Se edita en Admin > Marca y contacto; los códigos ya emitidos no cambian.
     */
    /** Seña en línea: ['enabled' => bool, 'amount_cents' => int]. Solo aplica si Recurrente está configurado. */
    public static function deposit(): array
    {
        $saved = static::site()['deposit'] ?? [];

        return [
            'enabled' => (bool) ($saved['enabled'] ?? false),
            'amount_cents' => max(0, (int) ($saved['amount_cents'] ?? 5000)),
        ];
    }

    /** Interruptor global de la tienda (Admin > Tienda). Encendida por defecto. */
    public static function shopEnabled(): bool
    {
        $value = static::where('key', 'shop')->first()?->value;

        return (bool) ($value['enabled'] ?? true);
    }

    public static function setShopEnabled(bool $enabled): void
    {
        static::updateOrCreate(['key' => 'shop'], ['value' => ['enabled' => $enabled]]);
    }

    /** La tienda se muestra al público si está encendida y tiene al menos un producto visible. */
    public static function shopAvailable(): bool
    {
        return static::shopEnabled() && Product::visible()->exists();
    }

    public static function codePrefix(): string
    {
        $prefix = strtoupper(trim((string) (static::site()['code_prefix'] ?? '')));

        return preg_match('/^[A-Z]{2,4}$/', $prefix) ? $prefix : 'CB';
    }

    public static function saveSite(array $value): array
    {
        $setting = static::updateOrCreate(['key' => 'site'], ['value' => $value]);

        return $setting->value;
    }
}
