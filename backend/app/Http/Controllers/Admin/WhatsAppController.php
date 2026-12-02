<?php

namespace App\Http\Controllers\Admin;

use App\Services\WhatsAppService;
use Illuminate\Http\Request;

/** Vincular el número de WhatsApp de la barbería (QR) y ver la cola de envíos. */
class WhatsAppController extends AdminController
{
    public function show(WhatsAppService $whatsapp)
    {
        return response()->json(['data' => $whatsapp->status()]);
    }

    public function logout(Request $request, WhatsAppService $whatsapp)
    {
        if (! $whatsapp->isConfigured()) {
            return response()->json(['message' => 'El servicio de WhatsApp no está configurado.'], 422);
        }

        $before = $whatsapp->status()['me'] ?? null;
        try {
            $whatsapp->logout();
        } catch (\Throwable $e) {
            report($e);

            return response()->json(['message' => 'No pudimos desvincular el número. Probá de nuevo en un momento.'], 503);
        }
        $this->audit($request, 'whatsapp.logout', 'whatsapp', null, $before['number'] ?? null);

        return response()->json(['message' => 'Número desvinculado. Escaneá el código nuevo para vincular otro.', 'data' => $whatsapp->status()]);
    }
}
