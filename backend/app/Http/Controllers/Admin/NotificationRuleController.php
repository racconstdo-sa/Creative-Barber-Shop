<?php

namespace App\Http\Controllers\Admin;

use App\Models\User;
use App\Services\MessageTemplates;
use App\Services\NotificationRules;
use App\Services\WhatsAppService;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/** Admin › Notificaciones › Reglas: qué avisos salen y a quién del equipo le llegan. */
class NotificationRuleController extends AdminController
{
    public function show()
    {
        return response()->json(['data' => $this->payload()]);
    }

    public function update(Request $request)
    {
        $data = $request->validate([
            'rules' => ['required', 'array'],
            'rules.*' => ['array'],
            'rules.*.enabled' => ['sometimes', 'boolean'],
            'rules.*.user_ids' => ['sometimes', 'array', 'max:50'],
            'rules.*.user_ids.*' => ['integer'],
            'rules.*.only_customers' => ['sometimes', 'boolean'],
            'rules.*.near_threshold' => ['sometimes', 'integer', 'min:1', 'max:100000'],
            'rules.*.max_rating' => ['sometimes', 'integer', 'between:1,4'],
        ], [
            'rules.*.near_threshold.integer' => 'Los puntos para «cerca de un premio» tienen que ser un número entero.',
            'rules.*.near_threshold.min' => 'Los puntos para «cerca de un premio» tienen que ser al menos 1.',
            'rules.*.near_threshold.max' => 'Los puntos para «cerca de un premio» pueden ser hasta 100000.',
            'rules.*.max_rating.integer' => 'Las estrellas de una reseña baja van de 1 a 4.',
            'rules.*.max_rating.between' => 'Las estrellas de una reseña baja van de 1 a 4.',
        ]);

        $catalog = NotificationRules::catalog();
        $before = NotificationRules::all();
        $staffIds = NotificationRules::staff()->pluck('id')->all();
        $rules = [];
        foreach ($catalog as $key => $def) {
            $row = $data['rules'][$key] ?? [];
            $rule = $before[$key];
            foreach (array_keys($def['defaults']) as $option) {
                if (array_key_exists($option, $row)) {
                    $rule[$option] = $row[$option];
                }
            }
            if (isset($rule['user_ids'])) {
                $ids = array_values(array_unique(array_map('intval', (array) $rule['user_ids'])));
                if (array_diff($ids, $staffIds)) {
                    throw ValidationException::withMessages(["rules.{$key}.user_ids" => 'Solo se puede avisar a personas del equipo.']);
                }
                $rule['user_ids'] = $ids;
            }
            $rules[$key] = $rule;
        }

        NotificationRules::save($rules);
        $this->audit($request, 'notification_rules.updated', 'setting', null, 'Reglas de notificaciones', $before, $rules);

        return response()->json(['message' => 'Reglas guardadas.', 'data' => $this->payload()]);
    }

    private function payload(): array
    {
        $values = NotificationRules::all();
        $rules = [];
        foreach (NotificationRules::catalog() as $key => $def) {
            $permission = $def['permission'] ?? null;
            $rules[] = [
                'key' => $key,
                'label' => $def['label'],
                'group' => $def['group'],
                'audience' => $def['audience'],
                'when' => $def['when'],
                'permission' => $permission,
                'permission_label' => $permission ? (NotificationRules::PERMISSION_LABELS[$permission] ?? $permission) : null,
                'has_template' => isset(MessageTemplates::CATALOG[$key]),
                'email_only' => $key === 'staff.whatsapp_disconnected',
            ] + $values[$key];
        }

        $whatsapp = app(WhatsAppService::class)->isConfigured();

        return [
            'rules' => $rules,
            // Para elegir quién recibe cada aviso: el equipo con los permisos que tiene.
            'staff' => NotificationRules::staff()->map(fn (User $user) => [
                'id' => $user->id,
                'name' => $user->name,
                'role' => $user->role,
                'channel' => $user->phone && $whatsapp && WhatsAppService::normalize($user->phone) ? 'whatsapp' : ($user->email ? 'email' : null),
                'contact' => $user->phone && $whatsapp && WhatsAppService::normalize($user->phone) ? $user->phone : $user->email,
                'permissions' => array_values(array_filter(
                    array_keys(NotificationRules::PERMISSION_LABELS),
                    fn (string $permission) => $user->hasPermission($permission),
                )),
            ])->values()->all(),
        ];
    }
}
