<?php

use App\Http\Middleware\EnsurePermission;
use App\Http\Middleware\EnsureRole;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware) {
        $middleware->alias([
            'role' => EnsureRole::class,
            'permission' => EnsurePermission::class,
        ]);

        $middleware->throttleApi();

        // En producción la API está detrás de Nginx (y opcionalmente Caddy para HTTPS).
        // Se confía solo en proxies de redes privadas: así la IP real del cliente
        // (límites de intentos) y el https:// de los enlaces firmados salen bien, y
        // un X-Forwarded-For falso enviado desde afuera no se tiene en cuenta.
        $middleware->trustProxies(
            at: array_filter(array_map('trim', explode(',', (string) env(
                'TRUSTED_PROXIES',
                '127.0.0.1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16',
            )))),
        );
    })
    ->withExceptions(function (Exceptions $exceptions) {
        // Aviso por correo de errores en producción (ALERT_EMAIL). Solo los que Laravel
        // reporta: no incluye validaciones, 404 ni accesos denegados.
        $exceptions->report(function (\Throwable $e) {
            app(\App\Services\ErrorAlertService::class)->notify($e);
        });

        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson()
        );

        // Un registro que no existe: mensaje en español en vez de "No query results for model
        // [App\Models\Order]" (Laravel lo deja pasar aunque APP_DEBUG esté apagado). Un abort(404,
        // 'texto') propio se respeta.
        $exceptions->render(function (\Symfony\Component\HttpKernel\Exception\NotFoundHttpException $e, Request $request) {
            if (! ($request->is('api/*') || $request->expectsJson())) {
                return null;
            }
            $previous = $e->getPrevious();
            if ($previous instanceof \Illuminate\Database\Eloquent\ModelNotFoundException) {
                $message = \App\Support\NotFoundMessages::forModel($previous->getModel());
            } elseif ($e->getMessage() !== '' && ! str_starts_with($e->getMessage(), 'The route ')) {
                $message = $e->getMessage();
            } else {
                $message = 'Esa dirección no existe.';
            }

            return response()->json(['message' => $message], 404);
        });
    })->create();
