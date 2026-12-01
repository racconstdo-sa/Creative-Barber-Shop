<?php

namespace App\Http\Controllers;

use App\Models\Appointment;
use App\Services\DepositService;
use App\Services\RecurrenteService;
use Illuminate\Http\Request;

/** POST /api/webhooks/recurrente — confirma señas pagadas. */
class RecurrenteWebhookController extends Controller
{
    public function __invoke(Request $request, RecurrenteService $recurrente, DepositService $deposits)
    {
        $payload = $request->getContent();
        if (! $recurrente->verifyWebhook($payload, $request->header('svix-id'), $request->header('svix-timestamp'), $request->header('svix-signature'))) {
            return response()->json(['message' => 'Firma inválida.'], 401);
        }

        $event = json_decode($payload, true) ?: [];
        $type = (string) ($event['event_type'] ?? $event['type'] ?? '');
        // Cuentas nuevas: intent.succeeded. Cuentas viejas: payment_intent.succeeded.
        if (! in_array($type, ['intent.succeeded', 'payment_intent.succeeded'], true)) {
            return response()->json(['ok' => true, 'ignored' => $type]);
        }

        $checkoutId = $event['checkout']['id'] ?? $event['data']['checkout']['id'] ?? null;
        $appointment = $checkoutId ? Appointment::where('deposit_checkout_id', $checkoutId)->first() : null;
        if ($appointment) {
            $deposits->markPaid($appointment);
        }

        // Siempre 200 (incluso si no es una seña nuestra) para que no reintente.
        return response()->json(['ok' => true]);
    }
}
