<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\NotificationLog;
use App\Services\NotificationLogService;
use Illuminate\Http\Request;

class NotificationLogController extends Controller
{
    public function index(Request $request)
    {
        $data = $request->validate([
            'q' => ['nullable', 'string', 'max:120'],
            'type' => ['nullable', 'string', 'max:60'],
            'status' => ['nullable', 'string', 'max:20'],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $query = NotificationLog::query()->with('user:id,name')->latest('id');
        if (!empty($data['q'])) {
            $q = $data['q'];
            $query->where(function ($inner) use ($q) {
                $inner->where('recipient', 'like', "%{$q}%")
                    ->orWhere('subject', 'like', "%{$q}%")
                    ->orWhere('body', 'like', "%{$q}%")
                    ->orWhere('type', 'like', "%{$q}%");
            });
        }
        if (!empty($data['type'])) $query->where('type', $data['type']);
        if (!empty($data['status'])) $query->where('status', $data['status']);

        $paginator = $query->paginate($data['per_page'] ?? 25);

        return response()->json([
            'data' => $paginator->getCollection()->map(fn (NotificationLog $log) => $log->toAdminArray())->values(),
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
        ]);
    }

    public function send(NotificationLog $notificationLog, NotificationLogService $notifications)
    {
        $notifications->attemptSend($notificationLog);
        $notificationLog->refresh();
        return response()->json([
            'message' => $notificationLog->status === 'sent' ? 'Notificación enviada.' : 'Intento de envío procesado.',
            'data' => $notificationLog->load('user:id,name')->toAdminArray(),
        ]);
    }

    public function sendPending(Request $request, NotificationLogService $notifications)
    {
        $data = $request->validate(['limit' => ['nullable', 'integer', 'min:1', 'max:100']]);
        $logs = NotificationLog::whereIn('status', ['logged', 'failed'])->latest('id')->limit($data['limit'] ?? 25)->get();
        $sent = 0; $failed = 0;
        foreach ($logs as $log) {
            $notifications->attemptSend($log);
            $log->refresh();
            if ($log->status === 'sent') $sent++; elseif ($log->status === 'failed') $failed++;
        }
        return response()->json(['message' => "Procesadas {$logs->count()} notificaciones.", 'processed' => $logs->count(), 'sent' => $sent, 'failed' => $failed]);
    }
}
