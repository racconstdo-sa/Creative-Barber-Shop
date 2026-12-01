<?php

namespace App\Providers;

use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        //
    }

    public function boot(): void
    {
        RateLimiter::for('api', function (Request $request) {
            return Limit::perMinute(120)->by($request->user()?->id ?: $request->ip());
        });

        RateLimiter::for('login', function (Request $request) {
            return Limit::perMinute(10)->by($request->ip());
        });

        // El enlace del correo apunta a la SPA, que llama a POST /api/auth/reset-password.
        ResetPassword::createUrlUsing(function ($user, string $token) {
            return rtrim((string) config('app.frontend_url'), '/').'/restablecer?'.http_build_query([
                'token' => $token,
                'email' => $user->getEmailForPasswordReset(),
            ]);
        });

        ResetPassword::toMailUsing(function ($user, string $token) {
            $url = call_user_func(ResetPassword::$createUrlCallback, $user, $token);
            $minutes = (int) config('auth.passwords.'.config('auth.defaults.passwords').'.expire', 60);

            return (new MailMessage)
                ->subject('Restablecer tu contraseña · '.config('app.name'))
                ->greeting('Hola '.$user->name.',')
                ->line('Recibimos un pedido para cambiar la contraseña de tu cuenta.')
                ->action('Crear contraseña nueva', $url)
                ->line("El enlace vence en {$minutes} minutos.")
                ->line('Si no lo pediste vos, ignorá este correo: tu contraseña sigue igual.')
                ->salutation((string) config('app.name'));
        });

        // El enlace firmado apunta a GET /api/auth/verify-email/{id}/{hash}, que redirige al sitio.
        VerifyEmail::toMailUsing(function ($user, string $url) {
            return (new MailMessage)
                ->subject('Confirmá tu correo · '.config('app.name'))
                ->greeting('Hola '.$user->name.',')
                ->line('Gracias por crear tu cuenta. Confirmá tu correo para poder canjear tus puntos.')
                ->action('Confirmar mi correo', $url)
                ->line('El enlace vence en 60 minutos. Si vence, pedí otro desde Mi cuenta.')
                ->line('Si no creaste esta cuenta, ignorá este correo.')
                ->salutation((string) config('app.name'));
        });
    }
}
