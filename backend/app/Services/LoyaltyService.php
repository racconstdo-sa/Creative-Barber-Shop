<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\LoyaltyTransaction;
use App\Models\Redemption;
use App\Models\Reward;
use App\Models\Setting;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class LoyaltyService
{
    /**
     * Puntos que corresponde a un monto según el multiplicador vigente.
     * El panel admin puede cambiar `points_per_quetzal`; la configuración de
     * entorno sólo se usa como respaldo cuando aún no hay settings guardados.
     */
    public function pointsFor(int $priceCents): int
    {
        $perQuetzal = (int) (Setting::site()['points_per_quetzal'] ?? config('loyalty.points_per_quetzal', 1));

        return intdiv(max(0, $priceCents), 100) * max(1, $perQuetzal);
    }

    /**
     * Acredita los puntos de un turno completado (al validar el QR).
     * Idempotente y seguro ante concurrencia: bloquea la fila del turno.
     */
    public function awardForAppointment(Appointment $appointment): int
    {
        return (int) DB::transaction(function () use ($appointment) {
            $locked = Appointment::whereKey($appointment->getKey())->lockForUpdate()->first();

            if (! $locked || $locked->points_awarded > 0) {
                return 0;
            }

            // Turno sin cuenta, o cargado a nombre de alguien del equipo (reservas viejas): se busca
            // la cuenta del cliente por correo o teléfono, así se registre después de reservar.
            $owner = $locked->user_id ? User::find($locked->user_id) : null;
            if (! $owner || $owner->isStaff()) {
                $client = User::clientFor($locked->customer_email, $locked->customer_phone);
                if ($client || $owner) {
                    $locked->forceFill(['user_id' => $client?->id])->save();
                    $appointment->setAttribute('user_id', $client?->id)->unsetRelation('user');
                }
            }

            if (! $locked->user_id) {
                return 0;
            }

            $points = $locked->points_expected > 0
                ? (int) $locked->points_expected
                : $this->pointsFor((int) $locked->price_cents);

            if ($points <= 0) {
                return 0;
            }

            LoyaltyTransaction::create([
                'user_id' => $locked->user_id,
                'points' => $points,
                'reason' => 'Corte completado · '.($appointment->service?->name ?? 'Servicio'),
                'appointment_id' => $locked->id,
            ]);

            $locked->forceFill(['points_awarded' => $points])->save();

            return $points;
        });
    }

    /**
     * Aviso al cliente de los puntos que sumó con un corte, con su saldo y, si aplica, el
     * premio que ya puede canjear o el que tiene cerca (según la regla, por defecto a 100 pts).
     * Devuelve false si no se mandó (sin puntos, sin cuenta o regla apagada).
     */
    public function notifyPointsEarned(Appointment $appointment, int $points): bool
    {
        if ($points <= 0 || ! NotificationRules::enabled('loyalty.points_earned')) {
            return false;
        }
        $appointment->loadMissing(['user', 'service', 'barber']);
        $user = $appointment->user;
        if (! $user) {
            return false;
        }

        $balance = $user->pointsBalance();
        $threshold = max(0, (int) (NotificationRules::rule('loyalty.points_earned')['near_threshold'] ?? NotificationRules::DEFAULT_NEAR_THRESHOLD));
        $rewards = Reward::where('is_active', true)
            ->where(fn ($q) => $q->whereNull('stock')->orWhere('stock', '>', 0))
            ->orderBy('points_cost')
            ->get(['id', 'name', 'points_cost']);
        $ready = $rewards->filter(fn (Reward $r) => $r->points_cost <= $balance)->last();
        $next = $rewards->first(fn (Reward $r) => $r->points_cost > $balance);
        $missing = $next ? $next->points_cost - $balance : null;
        $near = $missing !== null && $missing <= $threshold;

        $log = app(NotificationLogService::class)->log([
            'user_id' => $user->id,
            'type' => 'loyalty.points_earned',
            ...NotificationLogService::customerTarget($appointment->customer_email ?: $user->email, $appointment->customer_phone ?: $user->phone),
            'subject' => "Sumaste {$points} puntos",
            'template' => ['loyalty.points_earned', MessageTemplates::appointmentVars($appointment) + [
                'nombre' => MessageTemplates::firstName($user->name ?: $appointment->customer_name),
                'puntos' => (string) $points,
                'saldo' => (string) $balance,
                'premio_listo' => (string) ($ready?->name ?? ''),
                'premio' => $near ? (string) $next->name : '',
                'faltan' => $near ? (string) $missing : '',
            ]],
            'related_type' => 'appointment',
            'related_id' => $appointment->id,
            'meta' => ['code' => $appointment->code, 'points' => $points, 'balance' => $balance, 'ready_reward_id' => $ready?->id, 'near_reward_id' => $near ? $next->id : null],
        ]);

        return $log !== null;
    }

    public function balance(User $user): int
    {
        return $user->pointsBalance();
    }

    public function redeem(User $user, Reward $reward): Redemption
    {
        return DB::transaction(function () use ($user, $reward) {
            $lockedUser = User::whereKey($user->getKey())->lockForUpdate()->firstOrFail();
            $lockedReward = Reward::whereKey($reward->getKey())->lockForUpdate()->firstOrFail();

            if (! $lockedReward->is_active) {
                throw ValidationException::withMessages(['reward' => 'Ese premio no está disponible.']);
            }

            if ($lockedReward->stock !== null && $lockedReward->stock <= 0) {
                throw ValidationException::withMessages(['reward' => 'Ese premio está agotado.']);
            }

            $balance = $lockedUser->pointsBalance();

            if ($balance < $lockedReward->points_cost) {
                throw ValidationException::withMessages([
                    'reward' => 'Te faltan '.($lockedReward->points_cost - $balance).' puntos para canjearlo.',
                ]);
            }

            $redemption = Redemption::create([
                'user_id' => $lockedUser->id,
                'reward_id' => $lockedReward->id,
                'points_spent' => $lockedReward->points_cost,
                'status' => 'pending',
                'expires_at' => Carbon::now()->addDays((int) config('loyalty.redemption_ttl_days', 30)),
            ]);

            LoyaltyTransaction::create([
                'user_id' => $lockedUser->id,
                'points' => -$lockedReward->points_cost,
                'reason' => 'Canje · '.$lockedReward->name,
                'redemption_id' => $redemption->id,
            ]);

            if ($lockedReward->stock !== null) {
                $lockedReward->decrement('stock');
            }

            return $redemption->load('reward');
        });
    }
}
