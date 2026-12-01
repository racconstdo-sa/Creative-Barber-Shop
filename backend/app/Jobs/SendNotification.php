<?php

namespace App\Jobs;

use App\Models\NotificationLog;
use App\Services\NotificationLogService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/**
 * Envía una notificación registrada fuera del ciclo de la petición, para que
 * un correo o webhook lento no demore la reserva o el pedido del cliente.
 */
class SendNotification implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public function __construct(public int $notificationLogId)
    {
    }

    public function handle(NotificationLogService $service): void
    {
        $log = NotificationLog::find($this->notificationLogId);

        if ($log) {
            // attemptSend ya registra los errores en la propia fila (status=failed),
            // y desde Admin > Notificaciones se puede reintentar.
            $service->attemptSend($log);
        }
    }
}
