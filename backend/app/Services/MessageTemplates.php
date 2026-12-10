<?php

namespace App\Services;

use App\Models\Setting;

/**
 * Textos de los avisos a clientes y al equipo, editables en Admin › Notificaciones › Mensajes.
 * Si cada aviso sale o no, y a quién del equipo le llega, lo deciden las reglas (NotificationRules).
 *
 * Cada plantilla usa datos entre llaves ({nombre}, {fecha}, {enlace}…). Lo que va entre
 * [corchetes] solo se manda si todos sus datos tienen valor: "[ con {barbero}]" desaparece
 * cuando el turno no tiene barbero. Se guardan en el Setting "notification_templates":
 *   { cover_image: ?string, templates: { clave: { body: ?string, cover: bool } } }
 * body null = el texto de fábrica.
 *
 * Además, cada plantilla puede salir por WhatsApp con la foto de portada, que es una sola
 * para todos (la subida desde el panel o, si no hay, services.whatsapp.cover_image).
 */
class MessageTemplates
{
    public const SETTING_KEY = 'notification_templates';

    public const MAX_LENGTH = 1000; // WhatsApp corta el pie de una foto en ~1024

    /** Qué significa cada dato, para mostrarlo en el panel. */
    public const VARIABLES = [
        'nombre' => 'Primer nombre del cliente',
        'cliente' => 'Nombre completo del cliente',
        'codigo' => 'Código de la cita o del pedido',
        'fecha' => 'Fecha (día/mes/año)',
        'hora' => 'Hora (HH:MM)',
        'servicio' => 'Servicio reservado',
        'barbero' => 'Barbero que atiende',
        'enlace' => 'Enlace para abrir desde el mensaje',
        'negocio' => 'Nombre de la barbería',
        'puntos' => 'Puntos acreditados o regalados',
        'dias' => 'Días desde el último corte',
        'total' => 'Total del pedido (Q)',
        'estado' => 'Estado nuevo del pedido',
        'estado_anterior' => 'Estado anterior del pedido',
        'saldo' => 'Puntos que tiene el cliente en total',
        'premio_listo' => 'Premio más alto que ya puede canjear',
        'premio' => 'Próximo premio, si está cerca',
        'faltan' => 'Puntos que le faltan para el próximo premio',
        'productos' => 'Productos del pedido',
        'telefono' => 'Teléfono del cliente',
        'producto' => 'Producto',
        'stock' => 'Unidades que quedan',
        'minimo' => 'Punto de reorden del producto',
        'antes' => 'Fecha y hora anteriores',
        'estrellas' => 'Calificación (1 a 5)',
        'comentario' => 'Comentario de la reseña',
    ];

    private const APPOINTMENT_VARS = ['nombre', 'cliente', 'codigo', 'fecha', 'hora', 'servicio', 'barbero', 'enlace', 'negocio'];

    /** clave => [nombre, grupo, cuándo sale, datos disponibles, texto de fábrica, portada de fábrica] */
    public const CATALOG = [
        'appointment.created' => [
            'label' => 'Cita reservada', 'group' => 'Citas', 'when' => 'Al reservar (sin seña).',
            'vars' => self::APPOINTMENT_VARS,
            'body' => 'Cita {codigo} para {cliente} el {fecha} {hora}. Para ver, cancelar o agregarla a tu calendario: {enlace}',
            'cover' => true,
        ],
        'appointment.deposit_paid' => [
            'label' => 'Cita confirmada con seña', 'group' => 'Citas', 'when' => 'Cuando se acredita la seña pagada en línea.',
            'vars' => self::APPOINTMENT_VARS,
            'body' => 'Recibimos tu seña. Cita {codigo} el {fecha} {hora}. Para verla o agregarla al calendario: {enlace}',
            'cover' => false,
        ],
        'appointment.reminder' => [
            'label' => 'Recordatorio', 'group' => 'Citas', 'when' => 'El día anterior a la cita.',
            'vars' => self::APPOINTMENT_VARS,
            'body' => 'Recordatorio: cita {codigo} el {fecha} a las {hora}[ con {barbero}].',
            'cover' => false,
        ],
        'appointment.rescheduled' => [
            'label' => 'Cita reprogramada', 'group' => 'Citas', 'when' => 'Cuando el cliente mueve su cita.',
            'vars' => self::APPOINTMENT_VARS,
            'body' => 'La cita {codigo} se movió al {fecha} {hora}.',
            'cover' => false,
        ],
        'appointment.cancelled' => [
            'label' => 'Cita cancelada', 'group' => 'Citas', 'when' => 'Cuando el cliente cancela desde su cuenta o el enlace.',
            'vars' => self::APPOINTMENT_VARS,
            'body' => 'La cita {codigo} del {fecha} {hora} fue cancelada.',
            'cover' => false,
        ],
        'appointment.checked_in' => [
            'label' => 'Cita validada', 'group' => 'Citas', 'when' => 'Cuando el barbero escanea el QR al atender.',
            'vars' => [...self::APPOINTMENT_VARS, 'puntos'],
            'body' => 'La cita {codigo} fue validada en el panel.[ Se acreditaron {puntos} puntos.]',
            'cover' => false,
        ],
        'review.request' => [
            'label' => 'Pedido de reseña', 'group' => 'Después del corte', 'when' => 'Unas horas después del corte.',
            'vars' => ['nombre', 'cliente', 'barbero', 'servicio', 'enlace', 'negocio'],
            'body' => 'Hola {nombre}, gracias por venir. ¿Cómo te fue[ con {barbero}]? Contanos en un minuto: {enlace}',
            'cover' => false,
        ],
        'appointment.comeback' => [
            'label' => '"Ya te toca"', 'group' => 'Después del corte', 'when' => 'Cuando pasaron los días configurados sin volver.',
            'vars' => ['nombre', 'cliente', 'dias', 'barbero', 'enlace', 'negocio'],
            'body' => "Hola {nombre}, ya pasaron {dias} días desde tu último corte. Reservá tu próxima cita[ con {barbero}]: {enlace}\n\nSi no querés recibir este aviso, apagalo en Mi cuenta.",
            'cover' => false,
        ],
        'waitlist.slot_available' => [
            'label' => 'Lugar liberado (lista de espera)', 'group' => 'Después del corte', 'when' => 'Cuando se libera un horario que el cliente esperaba.',
            'vars' => ['nombre', 'cliente', 'servicio', 'fecha', 'hora', 'barbero', 'enlace', 'negocio'],
            'body' => 'Hola {nombre}, se liberó un lugar para {servicio} el {fecha} a las {hora} con {barbero}. Reservalo antes que otro: {enlace}',
            'cover' => false,
        ],
        'birthday' => [
            'label' => 'Cumpleaños', 'group' => 'Después del corte', 'when' => 'El día del cumpleaños del cliente.',
            'vars' => ['nombre', 'cliente', 'negocio', 'puntos'],
            'body' => '¡Feliz cumpleaños, {nombre}! De parte de todo {negocio}.[ Te regalamos {puntos} puntos para tu próximo canje.]',
            'cover' => false,
        ],
        'order.created' => [
            'label' => 'Pedido recibido', 'group' => 'Tienda', 'when' => 'Al hacer un pedido en la tienda.',
            'vars' => ['nombre', 'cliente', 'codigo', 'total', 'negocio'],
            'body' => 'Hola {nombre}, recibimos tu pedido {codigo} por {total}. Te avisamos cuando esté listo para retirar.',
            'cover' => false,
        ],
        'order.status_changed' => [
            'label' => 'Pedido cambió de estado', 'group' => 'Tienda', 'when' => 'Cuando el equipo cambia el estado del pedido.',
            'vars' => ['nombre', 'cliente', 'codigo', 'total', 'estado', 'estado_anterior', 'negocio'],
            'body' => 'Hola {nombre}, tu pedido {codigo} ahora está {estado}.',
            'cover' => false,
        ],
        'order.cancelled' => [
            'label' => 'Pedido cancelado', 'group' => 'Tienda', 'when' => 'Cuando el cliente cancela su pedido.',
            'vars' => ['nombre', 'cliente', 'codigo', 'total', 'negocio'],
            'body' => 'El pedido {codigo} fue cancelado por el cliente.',
            'cover' => false,
        ],
        'loyalty.points_earned' => [
            'label' => 'Puntos acreditados', 'group' => 'Puntos',
            'when' => 'Al validar un corte que suma puntos. Reemplaza a «Cita validada» para no mandar dos mensajes. Avisa si ya alcanza para un premio o si está cerca.',
            'vars' => ['nombre', 'cliente', 'codigo', 'servicio', 'barbero', 'puntos', 'saldo', 'premio_listo', 'premio', 'faltan', 'negocio'],
            'body' => '¡Gracias por venir, {nombre}! Sumaste {puntos} puntos y ahora tenés {saldo}.[ Ya te alcanza para canjear: {premio_listo}.][ Te faltan solo {faltan} puntos para {premio}.]',
            'cover' => false,
        ],
        'staff.order_created' => [
            'label' => 'Pedido nuevo', 'group' => 'Equipo', 'when' => 'Cuando entra un pedido en la tienda.',
            'vars' => ['cliente', 'telefono', 'codigo', 'total', 'productos', 'negocio'],
            'body' => "Pedido nuevo {codigo} de {cliente} por {total}.\n{productos}",
            'cover' => false,
        ],
        'staff.order_cancelled' => [
            'label' => 'Pedido cancelado', 'group' => 'Equipo', 'when' => 'Cuando se cancela un pedido (los productos vuelven al stock).',
            'vars' => ['cliente', 'telefono', 'codigo', 'total', 'productos', 'negocio'],
            'body' => "{cliente} canceló el pedido {codigo} por {total}. Si ya estaba preparado, volvé a poner los productos en la tienda.\n{productos}",
            'cover' => false,
        ],
        'staff.low_stock' => [
            'label' => 'Stock bajo', 'group' => 'Equipo', 'when' => 'Cuando una venta deja un producto en su punto de reorden o sin stock (una vez por cruce).',
            'vars' => ['producto', 'stock', 'minimo', 'negocio'],
            'body' => 'Stock bajo: quedan {stock} de {producto} (punto de reorden: {minimo}). Cargá una compra para reponerlo.',
            'cover' => false,
        ],
        'staff.appointment_created' => [
            'label' => 'Reserva nueva', 'group' => 'Equipo', 'when' => 'Cuando se reserva una cita.',
            'vars' => ['cliente', 'telefono', 'codigo', 'fecha', 'hora', 'servicio', 'barbero', 'negocio'],
            'body' => 'Reserva nueva {codigo}: {cliente} el {fecha} {hora}, {servicio}[ con {barbero}].',
            'cover' => false,
        ],
        'staff.appointment_rescheduled' => [
            'label' => 'Reprogramación', 'group' => 'Equipo', 'when' => 'Cuando se mueve una cita de fecha, hora o barbero.',
            'vars' => ['cliente', 'telefono', 'codigo', 'fecha', 'hora', 'antes', 'servicio', 'barbero', 'negocio'],
            'body' => '{cliente} movió la cita {codigo} del {antes} al {fecha} {hora}[ con {barbero}].',
            'cover' => false,
        ],
        'staff.appointment_cancelled' => [
            'label' => 'Cancelación', 'group' => 'Equipo', 'when' => 'Cuando se cancela una cita.',
            'vars' => ['cliente', 'telefono', 'codigo', 'fecha', 'hora', 'servicio', 'barbero', 'negocio'],
            'body' => '{cliente} canceló la cita {codigo} del {fecha} {hora}[ con {barbero}]. El horario quedó libre.',
            'cover' => false,
        ],
        'staff.review_low' => [
            'label' => 'Reseña baja', 'group' => 'Equipo', 'when' => 'Cuando un cliente deja una reseña con pocas estrellas.',
            'vars' => ['cliente', 'barbero', 'servicio', 'estrellas', 'comentario', 'negocio'],
            'body' => 'Reseña de {estrellas}/5 de {cliente}[ sobre {barbero}].[ "{comentario}"]',
            'cover' => false,
        ],
        'staff.whatsapp_disconnected' => [
            'label' => 'WhatsApp desconectado', 'group' => 'Equipo', 'when' => 'Cuando se cae la sesión de WhatsApp. Sale siempre por correo.',
            'vars' => ['negocio'],
            'body' => 'Se desconectó el WhatsApp de {negocio}: los avisos a clientes no están saliendo. Entrá a Admin › Notificaciones y escaneá el código QR para volver a vincularlo.',
            'cover' => false,
        ],
    ];

    public const ORDER_STATUS_LABELS = [
        'pending' => 'pendiente',
        'ready' => 'listo para retirar',
        'delivered' => 'entregado',
        'cancelled' => 'cancelado',
    ];

    /** @return array{cover_image: ?string, templates: array<string, array{body: ?string, cover: bool}>} */
    public static function saved(): array
    {
        $value = Setting::where('key', self::SETTING_KEY)->first()?->value;
        $value = is_array($value) ? $value : [];
        $templates = [];
        foreach (self::CATALOG as $key => $def) {
            $row = is_array($value['templates'][$key] ?? null) ? $value['templates'][$key] : [];
            $body = isset($row['body']) && is_string($row['body']) && trim($row['body']) !== '' ? $row['body'] : null;
            $templates[$key] = ['body' => $body, 'cover' => array_key_exists('cover', $row) ? (bool) $row['cover'] : $def['cover']];
        }

        return ['cover_image' => is_string($value['cover_image'] ?? null) && $value['cover_image'] !== '' ? $value['cover_image'] : null, 'templates' => $templates];
    }

    public static function save(array $data): void
    {
        Setting::updateOrCreate(['key' => self::SETTING_KEY], ['value' => $data]);
    }

    public static function body(string $key): string
    {
        return self::saved()['templates'][$key]['body'] ?? self::CATALOG[$key]['body'] ?? '';
    }

    public static function wantsCover(string $key): bool
    {
        return (bool) (self::saved()['templates'][$key]['cover'] ?? false);
    }

    /**
     * Arma el texto: reemplaza {datos}, saca los [tramos] con datos vacíos y limpia
     * espacios sobrantes. Nunca lanza: un dato desconocido queda tal cual.
     */
    public static function render(string $key, array $vars, ?string $template = null): string
    {
        $template ??= self::body($key);
        $vars['negocio'] ??= (string) (Setting::site()['name'] ?? config('app.name'));
        $value = fn (string $name) => trim((string) ($vars[$name] ?? ''));

        // [ ... ] solo si todos los {datos} de adentro tienen valor.
        $text = preg_replace_callback('/\[([^\[\]]*)\]/u', function ($m) use ($value) {
            preg_match_all('/\{([a-z_]+)\}/', $m[1], $names);
            foreach ($names[1] as $name) {
                if ($value($name) === '') {
                    return '';
                }
            }

            return $m[1];
        }, $template) ?? $template;

        $text = preg_replace_callback('/\{([a-z_]+)\}/', fn ($m) => array_key_exists($m[1], $vars) || $m[1] === 'negocio' ? $value($m[1]) : $m[0], $text) ?? $text;
        $text = preg_replace('/[ \t]+/u', ' ', $text) ?? $text;
        $text = preg_replace('/ +([.,;:!?])/u', '$1', $text) ?? $text;
        $text = implode("\n", array_map('trim', explode("\n", $text)));

        return trim(preg_replace("/\n{3,}/", "\n\n", $text) ?? $text);
    }

    /**
     * Para NotificationLogService::log: cuerpo armado y meta con la plantilla y si va con portada.
     *
     * @return array{body: string, meta: array<string, mixed>}
     */
    public static function apply(string $key, array $vars): array
    {
        $meta = ['template' => $key];
        if (self::wantsCover($key)) {
            $meta['whatsapp_cover'] = true;
        }

        return ['body' => self::render($key, $vars), 'meta' => $meta];
    }

    /** Datos {…} de una plantilla que esa plantilla no ofrece. */
    public static function unknownVariables(string $key, string $template): array
    {
        preg_match_all('/\{([^{}\s]*)\}/u', $template, $m);

        return array_values(array_unique(array_diff($m[1], self::CATALOG[$key]['vars'] ?? [])));
    }

    /** Archivo de la portada: la subida desde el panel o la de fábrica. Null si ninguna existe. */
    public static function coverPath(): ?string
    {
        $uploaded = self::uploadedFile(self::saved()['cover_image']);
        if ($uploaded) {
            return $uploaded;
        }
        $default = (string) config('services.whatsapp.cover_image');

        return $default !== '' && is_file($default) ? $default : null;
    }

    /** Solo se aceptan imágenes subidas al sitio (/storage/…), dentro del disco public. */
    public static function uploadedFile(?string $url): ?string
    {
        $path = (string) parse_url((string) $url, PHP_URL_PATH);
        if (! str_starts_with($path, '/storage/')) {
            return null;
        }
        $disk = \Illuminate\Support\Facades\Storage::disk('public');
        $root = realpath($disk->path(''));
        $file = realpath($disk->path(rawurldecode(substr($path, strlen('/storage/')))));

        return $root && $file && str_starts_with($file, $root.DIRECTORY_SEPARATOR) && is_file($file) ? $file : null;
    }

    /** Datos de una cita, comunes a todas sus plantillas. */
    public static function appointmentVars(\App\Models\Appointment $appointment): array
    {
        $appointment->loadMissing(['service', 'barber']);

        return [
            'nombre' => self::firstName($appointment->customer_name),
            'cliente' => (string) $appointment->customer_name,
            'codigo' => (string) $appointment->code,
            'fecha' => $appointment->date?->format('d/m/Y') ?? '',
            'hora' => substr((string) $appointment->start_time, 0, 5),
            'servicio' => (string) ($appointment->service?->name ?? ''),
            'barbero' => (string) ($appointment->barber?->name ?? ''),
            'enlace' => $appointment->manage_token ? $appointment->manageUrl() : '',
        ];
    }

    public static function orderVars(\App\Models\Order $order): array
    {
        return [
            'nombre' => self::firstName($order->customer_name),
            'cliente' => (string) $order->customer_name,
            'codigo' => (string) $order->code,
            'total' => 'Q'.number_format(((int) $order->total_cents) / 100, 2),
        ];
    }

    public static function orderStatus(?string $status): string
    {
        return self::ORDER_STATUS_LABELS[(string) $status] ?? (string) $status;
    }

    /** "HUGO DIAZ" → "Hugo". */
    public static function firstName(?string $name): string
    {
        $first = trim(explode(' ', trim((string) $name))[0] ?? '');

        return $first === '' ? '' : mb_convert_case(mb_strtolower($first), MB_CASE_TITLE);
    }
}
