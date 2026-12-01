<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use Illuminate\Http\Request;

class AuditLogController extends Controller
{
    public function index(Request $request)
    {
        $validated = $request->validate([
            'q' => ['nullable', 'string', 'max:120'],
            'action' => ['nullable', 'string', 'max:80'],
            'entity_type' => ['nullable', 'string', 'max:80'],
            'user_id' => ['nullable', 'integer', 'exists:users,id'],
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $query = AuditLog::with('user:id,name,email,role')->latest();

        if (!empty($validated['q'])) {
            $q = $validated['q'];
            $query->where(function ($inner) use ($q) {
                $inner->where('action', 'like', "%{$q}%")
                    ->orWhere('entity_type', 'like', "%{$q}%")
                    ->orWhere('entity_label', 'like', "%{$q}%")
                    ->orWhere('ip', 'like', "%{$q}%");
            });
        }
        if (!empty($validated['action'])) $query->where('action', $validated['action']);
        if (!empty($validated['entity_type'])) $query->where('entity_type', $validated['entity_type']);
        if (!empty($validated['user_id'])) $query->where('user_id', $validated['user_id']);
        if (!empty($validated['date_from'])) $query->whereDate('created_at', '>=', $validated['date_from']);
        if (!empty($validated['date_to'])) $query->whereDate('created_at', '<=', $validated['date_to']);

        $logs = $query->paginate((int) ($validated['per_page'] ?? 30));
        $logs->getCollection()->transform(fn (AuditLog $log) => $log->toAdminArray());

        return response()->json([
            'data' => $logs->items(),
            'meta' => [
                'current_page' => $logs->currentPage(),
                'last_page' => $logs->lastPage(),
                'per_page' => $logs->perPage(),
                'total' => $logs->total(),
            ],
        ]);
    }
}
