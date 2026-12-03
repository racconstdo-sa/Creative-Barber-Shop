<?php

namespace App\Console\Commands;

use App\Services\MessageTemplates;
use App\Models\LoyaltyTransaction;
use App\Models\NotificationLog;
use App\Models\Setting;
use App\Models\User;
use App\Services\NotificationLogService;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;

/** Saludo de cumpleaños (y puntos de regalo si están configurados). Una vez por año. */
class SendBirthdayGreetings extends Command
{
    protected $signature = 'app:send-birthday-greetings';

    protected $description = 'Saluda a los clientes que cumplen años hoy.';

    public function handle(NotificationLogService $notifications): int
    {
        $today = Carbon::today();
        $points = Setting::customerRules()['birthday_points'];
        $site = Setting::site();
        $name = (string) ($site['name'] ?? config('app.name'));
        $sent = 0;

        $users = User::where('role', User::ROLE_CLIENT)->whereNotNull('birthday')->get()
            ->filter(function (User $u) use ($today) {
                $b = $u->birthday;
                // 29 de febrero: se saluda el 28 en años no bisiestos.
                if ($b->month === 2 && $b->day === 29 && ! $today->isLeapYear()) {
                    return $today->month === 2 && $today->day === 28;
                }

                return $b->month === $today->month && $b->day === $today->day;
            });

        foreach ($users as $user) {
            $already = NotificationLog::where('type', 'birthday')->where('user_id', $user->id)
                ->whereYear('created_at', $today->year)->exists();
            if ($already) {
                continue;
            }

            if ($points > 0) {
                LoyaltyTransaction::create(['user_id' => $user->id, 'points' => $points, 'reason' => 'Regalo de cumpleaños']);
            }

            $notifications->log([
                'user_id' => $user->id,
                'type' => 'birthday',
                ...NotificationLogService::customerTarget($user->email, $user->phone),
                'subject' => "¡Feliz cumpleaños, ".MessageTemplates::firstName($user->name)."!",
                'template' => ['birthday', [
                    'nombre' => MessageTemplates::firstName($user->name), 'cliente' => (string) $user->name,
                    'negocio' => $name, 'puntos' => $points > 0 ? (string) $points : '',
                ]],
                'meta' => ['points' => $points],
            ]);
            $sent++;
        }

        $this->info("Saludos de cumpleaños: {$sent}");

        return self::SUCCESS;
    }
}
