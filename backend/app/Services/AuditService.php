<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Http\Request;

class AuditService
{
    public function log(
        ?User $user,
        string $action,
        ?string $entityType = null,
        int|string|null $entityId = null,
        ?string $entityLabel = null,
        mixed $before = null,
        mixed $after = null,
        mixed $meta = null,
        ?Request $request = null,
    ): ?AuditLog {
        try {
            $req = $request ?? request();
            return AuditLog::create([
                'user_id' => $user?->id,
                'action' => $action,
                'entity_type' => $entityType,
                'entity_id' => $entityId !== null ? (int) $entityId : null,
                'entity_label' => $entityLabel,
                'before' => $before,
                'after' => $after,
                'meta' => $meta,
                'ip' => $req?->ip(),
            ]);
        } catch (\Throwable $e) {
            report($e);
            return null;
        }
    }
}
