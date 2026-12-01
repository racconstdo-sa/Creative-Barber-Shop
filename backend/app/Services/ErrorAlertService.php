<?php

namespace App\Services;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Mail;
use Throwable;

/**
 * Manda un correo a ALERT_EMAIL cuando algo falla en producción, como máximo uno
 * cada 15 minutos por el mismo error (clase + archivo + línea). Nunca lanza
 * excepciones: si el correo falla, solo queda en el log.
 */
class ErrorAlertService
{
    public function enabled(): bool
    {
        return filled(config('app.alert_email')) && (bool) config('app.error_alerts', app()->environment('production'));
    }

    public function notify(Throwable $e): void
    {
        if (! $this->enabled()) {
            return;
        }

        try {
            $fingerprint = 'error-alert:'.md5(get_class($e).'|'.$e->getFile().'|'.$e->getLine());
            if (! Cache::add($fingerprint, 1, now()->addMinutes(15))) {
                return;
            }

            $request = app()->runningInConsole() ? null : request();
            $body = implode("\n", array_filter([
                'Error en '.config('app.name').' ('.config('app.url').')',
                '',
                get_class($e).': '.$e->getMessage(),
                'En '.str_replace(base_path().'/', '', $e->getFile()).':'.$e->getLine(),
                $request ? 'Pedido: '.$request->method().' '.$request->fullUrl() : 'Origen: tarea programada o comando',
                $request?->user() ? 'Usuario: #'.$request->user()->id : null,
                'Hora: '.now()->toDateTimeString(),
                '',
                'Los próximos 15 minutos no se repite este aviso. Detalle completo en el log del contenedor app.',
            ]));

            Mail::raw($body, fn ($m) => $m->to((string) config('app.alert_email'))
                ->subject('⚠ Error en '.config('app.name').': '.mb_strimwidth($e->getMessage(), 0, 80, '…')));
        } catch (Throwable) {
            // Nunca romper el manejo de errores por la alerta.
        }
    }
}
