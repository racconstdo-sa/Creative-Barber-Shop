<?php

namespace App\Http\Controllers;

use App\Services\NotificationLogService;
use App\Services\StaffAlertService;
use App\Services\WhatsAppService;
use Illuminate\Http\Request;

/**
 * POST /api/whatsapp/events — avisos del servicio interno de WhatsApp:
 *   {type: "result", ref, status: sent|failed|expired, message_id?, error?}
 *   {type: "status", status: starting|qr_pending|connected|disconnected}
 */
class WhatsAppEventsController extends Controller
{
    public function __invoke(Request $request, NotificationLogService $notifications)
    {
        if (! WhatsAppService::validToken($request->header('X-Whatsapp-Token'))) {
            return response()->json(['message' => 'Token inválido.'], 401);
        }

        $event = $request->validate([
            'type' => ['required', 'string', 'in:result,status'],
            'status' => ['required', 'string', 'max:30'],
            'ref' => ['nullable'],
            'message_id' => ['nullable', 'string', 'max:255'],
            'error' => ['nullable', 'string', 'max:1000'],
        ]);

        if ($event['type'] === 'result') {
            $notifications->handleServiceResult($event);

            return response()->json(['ok' => true]);
        }

        if ($event['status'] === 'disconnected') {
            app(StaffAlertService::class)->whatsappDisconnected();
        }

        return response()->json(['ok' => true, 'retried' => $notifications->handleServiceStatus($event['status'])]);
    }
}
