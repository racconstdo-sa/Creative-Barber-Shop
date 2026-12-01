<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Services\AuditService;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

abstract class AdminController extends Controller
{
    /**
     * Genera un slug único para el modelo indicado.
     */
    protected function uniqueSlug(string $model, string $name, ?int $ignoreId = null): string
    {
        $base = Str::slug($name) ?: 'item';
        $slug = $base;
        $suffix = 2;

        while ($model::query()
            ->where('slug', $slug)
            ->when($ignoreId, fn ($query) => $query->where('id', '!=', $ignoreId))
            ->exists()) {
            $slug = $base.'-'.$suffix++;
        }

        return $slug;
    }

    protected function archived(string $message)
    {
        return response()->json(['message' => $message]);
    }

    protected function audit(Request $request, string $action, ?string $entityType = null, int|string|null $entityId = null, ?string $entityLabel = null, mixed $before = null, mixed $after = null, mixed $meta = null): void
    {
        app(AuditService::class)->log($request->user(), $action, $entityType, $entityId, $entityLabel, $before, $after, $meta, $request);
    }
}
