<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\Setting;
use Illuminate\Support\Carbon;

/**
 * Cuenta las faltas que marcó el equipo (turnos "no_show" que no cerró el
 * sistema solo) de un cliente, ya sea por su cuenta o
 * por su teléfono si reservó como invitado, dentro de la ventana configurada.
 */
class NoShowService
{
    public function countFor(?int $userId, ?string $phone): int
    {
        $rules = Setting::customerRules();
        $phoneKey = Appointment::phoneKey($phone);

        if (! $userId && ! $phoneKey) {
            return 0;
        }

        return Appointment::where('status', Appointment::STATUS_NO_SHOW)
            ->where('auto_closed', false)
            ->whereDate('date', '>=', Carbon::today()->subDays(max(1, $rules['no_show_window_days'])))
            ->where(function ($query) use ($userId, $phoneKey) {
                if ($userId) {
                    $query->orWhere('user_id', $userId);
                }
                if ($phoneKey) {
                    $query->orWhere('phone_key', $phoneKey);
                }
            })
            ->count();
    }

    /**
     * Igual que countFor pero para muchos clientes con una sola consulta (listas
     * del panel y la agenda). Recibe [clave => [userId, teléfono]] y devuelve
     * [clave => faltas].
     *
     * @param  array<array-key, array{0: ?int, 1: ?string}>  $people
     * @return array<array-key, int>
     */
    public function countsFor(array $people): array
    {
        $keys = [];
        $userIds = [];
        $phoneKeys = [];
        foreach ($people as $index => [$userId, $phone]) {
            $phoneKey = Appointment::phoneKey($phone);
            $keys[$index] = [$userId ?: null, $phoneKey];
            if ($userId) $userIds[$userId] = true;
            if ($phoneKey) $phoneKeys[$phoneKey] = true;
        }

        $result = array_fill_keys(array_keys($people), 0);
        if (! $userIds && ! $phoneKeys) {
            return $result;
        }

        $rules = Setting::customerRules();
        $rows = Appointment::where('status', Appointment::STATUS_NO_SHOW)
            ->where('auto_closed', false)
            ->whereDate('date', '>=', Carbon::today()->subDays(max(1, $rules['no_show_window_days'])))
            ->where(function ($query) use ($userIds, $phoneKeys) {
                if ($userIds) $query->orWhereIn('user_id', array_keys($userIds));
                if ($phoneKeys) $query->orWhereIn('phone_key', array_keys($phoneKeys));
            })
            ->get(['id', 'user_id', 'phone_key']);

        foreach ($keys as $index => [$userId, $phoneKey]) {
            $result[$index] = $rows->filter(fn ($row) => ($userId && (int) $row->user_id === (int) $userId)
                || ($phoneKey && $row->phone_key === $phoneKey))->count();
        }

        return $result;
    }

    public function isBlocked(?int $userId, ?string $phone): bool
    {
        $limit = Setting::customerRules()['no_show_limit'];

        return $limit > 0 && $this->countFor($userId, $phone) >= $limit;
    }
}
