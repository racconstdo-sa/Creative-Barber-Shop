<?php

namespace App\Http\Controllers\Admin;

use App\Models\Campaign;
use App\Services\ClientInsightsService;
use App\Services\MessageTemplates;
use App\Services\NotificationLogService;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

/** Métricas de clientes (reports.view) y campañas (campaigns.manage). */
class InsightsController extends AdminController
{
    public function __construct(private readonly ClientInsightsService $insights) {}

    public function clients(Request $request)
    {
        $data = $request->validate([
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
        ]);
        $to = $data['to'] ?? Carbon::today()->toDateString();
        $from = $data['from'] ?? Carbon::parse($to)->subDays(29)->toDateString();

        return response()->json($this->insights->report($from, $to));
    }

    private function segmentRules(): array
    {
        return [
            'segment' => ['required', 'array'],
            'segment.type' => ['required', 'in:all,inactive,birthday_month,barber'],
            'segment.days' => ['required_if:segment.type,inactive', 'integer', 'min:7', 'max:730'],
            'segment.barber_id' => ['required_if:segment.type,barber', 'integer', 'exists:barbers,id'],
        ];
    }

    public function preview(Request $request)
    {
        $data = $request->validate($this->segmentRules());
        $users = $this->insights->segment($data['segment']);

        return response()->json([
            'count' => $users->count(),
            'sample' => $users->take(8)->map(fn ($u) => ['name' => $u->name, 'email' => $u->email])->values(),
        ]);
    }

    public function index()
    {
        return response()->json(['data' => Campaign::with('author:id,name')->latest()->limit(50)->get()->map->toAdminArray()->values()]);
    }

    public function send(Request $request, NotificationLogService $notifications)
    {
        $data = $request->validate($this->segmentRules() + [
            'name' => ['required', 'string', 'max:120'],
            'message' => ['required', 'string', 'min:10', 'max:700'],
        ]);

        $users = $this->insights->segment($data['segment']);
        if ($users->isEmpty()) {
            return response()->json(['message' => 'Ese grupo no tiene clientes para escribirles.'], 422);
        }

        $campaign = Campaign::create([
            'name' => $data['name'],
            'segment' => $data['segment'],
            'message' => $data['message'],
            'recipients' => $users->count(),
            'created_by' => $request->user()->id,
        ]);

        // Mismos datos que los mensajes de Notificaciones: {nombre}, {cliente}, {negocio} y
        // [tramos opcionales]. {{first_name}} y {{name}} (formato viejo) se siguen aceptando.
        $template = str_replace(['{{first_name}}', '{{name}}'], ['{nombre}', '{cliente}'], $data['message']);
        foreach ($users as $user) {
            $body = MessageTemplates::render('campaign', [
                'nombre' => MessageTemplates::firstName($user->name),
                'cliente' => (string) $user->name,
            ], $template)."\n\nSi no querés recibir estos mensajes, desactivalos en Mi cuenta.";
            $notifications->log([
                'user_id' => $user->id,
                'type' => 'campaign',
                ...NotificationLogService::customerTarget($user->email, $user->phone),
                'subject' => $data['name'],
                'body' => $body,
                'related_type' => 'campaign',
                'related_id' => $campaign->id,
                'meta' => ['campaign_id' => $campaign->id],
            ]);
        }

        $this->audit($request, 'campaign.sent', 'campaign', $campaign->id, $campaign->name, null, $campaign->toAdminArray());

        return response()->json([
            'message' => "Campaña en camino a {$campaign->recipients} cliente(s). Seguí los envíos en Notificaciones.",
            'data' => $campaign->toAdminArray(),
        ], 201);
    }
}
