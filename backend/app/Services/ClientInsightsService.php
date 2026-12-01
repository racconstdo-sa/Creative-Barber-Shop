<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * Métricas de clientes y segmentos para campañas. Un "cliente" se identifica por
 * su cuenta o, si reservó como invitado, por su teléfono (últimos 8 dígitos).
 */
class ClientInsightsService
{
    private static function key(Appointment $a): ?string
    {
        return $a->user_id ? 'u'.$a->user_id : ($a->phone_key ? 'p'.$a->phone_key : null);
    }

    /** Visitas completadas del último año agrupadas por cliente. */
    private function visitsByClient(): Collection
    {
        return Appointment::where('status', Appointment::STATUS_COMPLETED)
            ->whereDate('date', '>=', Carbon::today()->subDays(365)->toDateString())
            ->orderBy('date')
            ->get(['id', 'user_id', 'phone_key', 'customer_name', 'customer_phone', 'customer_email', 'barber_id', 'date'])
            ->groupBy(fn (Appointment $a) => self::key($a))
            ->forget('');
    }

    public function report(string $from, string $to): array
    {
        $visits = $this->visitsByClient();
        $upcoming = Appointment::booked()->whereDate('date', '>=', Carbon::today()->toDateString())->get(['user_id', 'phone_key'])
            ->map(fn ($a) => self::key($a))->filter()->flip();

        // Nuevos vs. recurrentes en el período (por la primera visita del cliente).
        $inPeriod = Appointment::where('status', Appointment::STATUS_COMPLETED)
            ->whereDate('date', '>=', $from)->whereDate('date', '<=', $to)
            ->get(['user_id', 'phone_key', 'date'])
            ->map(fn ($a) => self::key($a))->filter()->unique();
        $firstVisit = Appointment::where('status', Appointment::STATUS_COMPLETED)
            ->get(['user_id', 'phone_key', 'date'])
            ->groupBy(fn ($a) => self::key($a))
            ->map(fn ($rows) => $rows->min(fn ($a) => $a->date->toDateString()));
        $new = $inPeriod->filter(fn ($k) => ($firstVisit[$k] ?? $from) >= $from)->count();

        // Cada cuánto vuelven (clientes con 2+ visitas en el año).
        $intervals = $visits->map(function ($rows) {
            if ($rows->count() < 2) {
                return null;
            }
            $dates = $rows->map(fn ($a) => $a->date)->values();
            $gaps = [];
            for ($i = 1; $i < $dates->count(); $i++) {
                $gaps[] = $dates[$i - 1]->diffInDays($dates[$i]);
            }

            return array_sum($gaps) / count($gaps);
        })->filter();

        // En riesgo: no vinieron en el doble de su frecuencia habitual (o 60 días) y no tienen turno.
        $atRisk = $visits->map(function ($rows, $key) use ($intervals, $upcoming) {
            $last = $rows->last();
            $days = (int) $last->date->diffInDays(Carbon::today());
            $usual = (float) ($intervals[$key] ?? 0);
            $limit = $usual > 0 ? max(21, (int) round($usual * 2)) : 60;
            if ($days < $limit || isset($upcoming[$key])) {
                return null;
            }

            return [
                'name' => $last->customer_name,
                'phone' => $last->customer_phone,
                'email' => $last->customer_email,
                'user_id' => $last->user_id,
                'last_visit' => $last->date->toDateString(),
                'days_since' => $days,
                'visits' => $rows->count(),
                'usual_every_days' => $usual > 0 ? (int) round($usual) : null,
            ];
        })->filter()->sortByDesc('visits')->values();

        // Retención: de los clientes del período anterior (mismo largo), cuántos volvieron en este.
        $length = Carbon::parse($from)->diffInDays(Carbon::parse($to)) + 1;
        $prevFrom = Carbon::parse($from)->subDays($length)->toDateString();
        $prevTo = Carbon::parse($from)->subDay()->toDateString();
        $previous = Appointment::where('status', Appointment::STATUS_COMPLETED)
            ->whereDate('date', '>=', $prevFrom)->whereDate('date', '<=', $prevTo)
            ->get(['user_id', 'phone_key'])->map(fn ($a) => self::key($a))->filter()->unique();
        $returned = $previous->intersect($inPeriod)->count();

        // Días y horas más pedidos (turnos reservados en el período, sin cancelados).
        $heat = [];
        Appointment::whereIn('status', [Appointment::STATUS_PENDING, Appointment::STATUS_CONFIRMED, Appointment::STATUS_COMPLETED, Appointment::STATUS_NO_SHOW])
            ->whereDate('date', '>=', $from)->whereDate('date', '<=', $to)
            ->get(['date', 'start_time'])
            ->each(function ($a) use (&$heat) {
                $dow = (int) $a->date->dayOfWeek;
                $hour = (int) substr((string) $a->start_time, 0, 2);
                $heat[$dow][$hour] = ($heat[$dow][$hour] ?? 0) + 1;
            });

        return [
            'from' => $from,
            'to' => $to,
            'clients_in_period' => $inPeriod->count(),
            'new_clients' => $new,
            'returning_clients' => $inPeriod->count() - $new,
            'avg_return_days' => $intervals->count() ? (int) round($intervals->avg()) : null,
            'retention' => [
                'previous_clients' => $previous->count(),
                'returned' => $returned,
                'percent' => $previous->count() ? (int) round($returned * 100 / $previous->count()) : null,
            ],
            'at_risk' => $atRisk->take(50)->values(),
            'at_risk_total' => $atRisk->count(),
            'heatmap' => $heat,
        ];
    }

    /**
     * Destinatarios de una campaña: solo clientes con cuenta que no se dieron de baja.
     *
     * @param  array{type: string, days?: int, barber_id?: int}  $segment
     */
    public function segment(array $segment): Collection
    {
        $base = User::where('role', User::ROLE_CLIENT)->where('marketing_opt_out', false);

        return match ($segment['type'] ?? '') {
            'all' => $base->get(),
            'birthday_month' => $base->whereNotNull('birthday')->get()
                ->filter(fn (User $u) => $u->birthday->month === Carbon::today()->month)->values(),
            'barber' => $base->whereHas('appointments', fn ($q) => $q
                ->where('status', Appointment::STATUS_COMPLETED)
                ->where('barber_id', (int) ($segment['barber_id'] ?? 0)))->get(),
            'inactive' => $base->whereHas('appointments', fn ($q) => $q->where('status', Appointment::STATUS_COMPLETED))
                ->whereDoesntHave('appointments', fn ($q) => $q
                    ->where(fn ($inner) => $inner
                        ->where(fn ($c) => $c->where('status', Appointment::STATUS_COMPLETED)
                            ->whereDate('date', '>', Carbon::today()->subDays(max(1, (int) ($segment['days'] ?? 60)))->toDateString()))
                        ->orWhere(fn ($b) => $b->whereIn('status', [Appointment::STATUS_PENDING, Appointment::STATUS_CONFIRMED])
                            ->whereDate('date', '>=', Carbon::today()->toDateString()))))
                ->get(),
            default => collect(),
        };
    }
}
