<?php

namespace App\Services;

use App\Models\Setting;
use App\Models\User;
use Illuminate\Support\Collection;

/**
 * Admin › Notificaciones › Reglas: qué avisos salen y a quién.
 *
 * Cada regla corresponde a un tipo de aviso (el mismo "type" del registro). Las de clientes
 * y las del equipo usan las plantillas editables de MessageTemplates; las de barberos tienen
 * texto fijo. Se guardan en el Setting "notification_rules":
 *   { rules: { tipo: { enabled: bool, user_ids?: int[], only_customers?: bool, near_threshold?: int, max_rating?: int } } }
 * Lo que no está guardado usa el valor de fábrica.
 */
class NotificationRules
{
    public const SETTING_KEY = 'notification_rules';

    /** Avisos a barberos (BarberAlertService): no tienen plantilla. */
    private const BARBER_RULES = [
        'barber.appointment_created' => ['label' => 'Turno nuevo', 'when' => 'Cuando le reservan un turno al barbero.'],
        'barber.appointment_cancelled' => ['label' => 'Turno cancelado o reasignado', 'when' => 'Cuando se cancela un turno suyo o pasa a otro barbero.'],
        'barber.appointment_moved' => ['label' => 'Turno movido', 'when' => 'Cuando cambia la fecha u hora de un turno suyo.'],
    ];

    /**
     * Lo que suma cada aviso al equipo: el permiso que tiene que tener quien lo recibe y las
     * opciones que se pueden ajustar.
     */
    private const STAFF_RULES = [
        'staff.order_created' => ['permission' => 'orders.manage'],
        'staff.order_cancelled' => ['permission' => 'orders.manage', 'only_customers' => true],
        'staff.low_stock' => ['permission' => 'catalog.manage'],
        'staff.appointment_created' => ['permission' => 'appointments.manage', 'only_customers' => true],
        'staff.appointment_rescheduled' => ['permission' => 'appointments.manage', 'only_customers' => true],
        'staff.appointment_cancelled' => ['permission' => 'appointments.manage', 'only_customers' => true],
        'staff.review_low' => ['permission' => 'catalog.manage', 'max_rating' => 2],
        'staff.whatsapp_disconnected' => ['permission' => 'settings.manage'],
    ];

    public const PERMISSION_LABELS = [
        'orders.manage' => 'Pedidos',
        'catalog.manage' => 'Catálogo',
        'appointments.manage' => 'Citas',
        'settings.manage' => 'Configuración',
    ];

    public const DEFAULT_NEAR_THRESHOLD = 100;

    /**
     * Todas las reglas con su valor de fábrica.
     *
     * @return array<string, array{label: string, group: string, audience: string, when: string, defaults: array<string, mixed>, permission?: string}>
     */
    public static function catalog(): array
    {
        $rules = [];
        foreach (MessageTemplates::CATALOG as $key => $def) {
            $staff = self::STAFF_RULES[$key] ?? null;
            $defaults = ['enabled' => true];
            if ($staff) {
                $defaults['user_ids'] = [];
                if (array_key_exists('only_customers', $staff)) $defaults['only_customers'] = $staff['only_customers'];
                if (array_key_exists('max_rating', $staff)) $defaults['max_rating'] = $staff['max_rating'];
            }
            if ($key === 'loyalty.points_earned') {
                $defaults['near_threshold'] = self::DEFAULT_NEAR_THRESHOLD;
            }
            $rules[$key] = [
                'label' => $def['label'],
                'group' => $def['group'],
                'audience' => $staff ? 'staff' : 'client',
                'when' => $def['when'],
                'defaults' => $defaults,
            ] + ($staff ? ['permission' => $staff['permission']] : []);
        }
        foreach (self::BARBER_RULES as $key => $def) {
            $rules[$key] = $def + ['group' => 'Barberos', 'audience' => 'barber', 'defaults' => ['enabled' => true]];
        }

        return $rules;
    }

    /** Valores guardados sobre los de fábrica. @return array<string, array<string, mixed>> */
    public static function all(): array
    {
        $value = Setting::where('key', self::SETTING_KEY)->first()?->value;
        $saved = is_array($value['rules'] ?? null) ? $value['rules'] : [];

        $rules = [];
        foreach (self::catalog() as $key => $def) {
            $row = is_array($saved[$key] ?? null) ? $saved[$key] : [];
            $rules[$key] = array_merge($def['defaults'], array_intersect_key($row, $def['defaults']));
        }

        return $rules;
    }

    public static function save(array $rules): void
    {
        Setting::updateOrCreate(['key' => self::SETTING_KEY], ['value' => ['rules' => $rules]]);
    }

    /** Avisos que no tienen regla propia. */
    private const OTHER_LABELS = ['campaign' => 'Campaña'];

    /**
     * Nombre legible de un aviso para el registro. Con plantilla (p. ej. la seña pagada, que se
     * registra como appointment.created) se usa el nombre de la plantilla.
     */
    public static function label(string $type, ?string $template = null): string
    {
        $catalog = self::catalog();

        return $catalog[$template ?? '']['label'] ?? $catalog[$type]['label'] ?? self::OTHER_LABELS[$type] ?? $type;
    }

    /** Los tipos sin regla (campañas, compras…) siempre salen. */
    public static function enabled(string $type): bool
    {
        return (bool) (self::all()[$type]['enabled'] ?? true);
    }

    /** @return array<string, mixed> */
    public static function rule(string $type): array
    {
        return self::all()[$type] ?? ['enabled' => true];
    }

    public static function permissionFor(string $type): ?string
    {
        return self::STAFF_RULES[$type]['permission'] ?? null;
    }

    /** Personas del equipo (no clientes ni barberos sin otros permisos) que pueden recibir avisos. */
    public static function staff(): Collection
    {
        return User::query()
            ->whereIn('role', [User::ROLE_ADMIN, User::ROLE_RECEPTIONIST, User::ROLE_BARBER])
            ->orderBy('name')
            ->get();
    }

    /**
     * Quién recibe un aviso al equipo: los elegidos en la regla o, si no eligieron a nadie,
     * todos los que tienen el permiso. Siempre deben tener el permiso.
     */
    public static function recipients(string $type): Collection
    {
        $permission = self::permissionFor($type);
        if (! $permission) {
            return collect();
        }
        $chosen = array_map('intval', (array) (self::rule($type)['user_ids'] ?? []));

        return self::staff()
            ->filter(fn (User $user) => $user->hasPermission($permission))
            ->when($chosen !== [], fn (Collection $users) => $users->filter(fn (User $user) => in_array($user->id, $chosen, true)))
            ->values();
    }
}
