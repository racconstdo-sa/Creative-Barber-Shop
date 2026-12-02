<?php

namespace App\Http\Controllers\Admin;

use App\Models\Redemption;
use Illuminate\Http\Request;

/** Canjes de puntos: quién canjeó qué, cuándo se entregó y qué barbero lo aplicó. */
class RedemptionController extends AdminController
{
    public function index(Request $request)
    {
        $data = $request->validate([
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:date_from'],
            'status' => ['nullable', 'in:pending,used,expired,cancelled'],
            'barber_id' => ['nullable', 'integer'],
            'q' => ['nullable', 'string', 'max:80'],
            'per_page' => ['nullable', 'integer', 'min:10', 'max:100'],
        ]);

        // La fecha de un canje usado es cuándo se entregó; la de los demás, cuándo se canjeó.
        $day = 'DATE(COALESCE(redemptions.used_at, redemptions.created_at))';

        $query = Redemption::query()
            ->when($data['date_from'] ?? null, fn ($q, $v) => $q->whereRaw("$day >= ?", [$v]))
            ->when($data['date_to'] ?? null, fn ($q, $v) => $q->whereRaw("$day <= ?", [$v]))
            ->when($data['status'] ?? null, fn ($q, $v) => $q->where('status', $v))
            ->when($data['barber_id'] ?? null, fn ($q, $v) => $q->where('barber_id', $v))
            ->when(trim((string) ($data['q'] ?? '')), function ($q, $term) {
                $like = '%'.$term.'%';
                $q->where(fn ($w) => $w->where('code', 'like', $like)
                    ->orWhereHas('user', fn ($u) => $u->where('name', 'like', $like)->orWhere('phone', 'like', $like))
                    ->orWhereHas('reward', fn ($r) => $r->where('name', 'like', $like)));
            });

        $summary = [
            'redemptions' => (clone $query)->count(),
            'points' => (int) (clone $query)->sum('points_spent'),
            'used' => (clone $query)->where('status', 'used')->count(),
            'pending' => (clone $query)->where('status', 'pending')->count(),
        ];

        $page = $query->with(['reward', 'user', 'barber', 'usedBy'])
            ->orderByRaw('COALESCE(redemptions.used_at, redemptions.created_at) DESC')
            ->orderByDesc('id')
            ->paginate($data['per_page'] ?? 25);

        return response()->json([
            'data' => collect($page->items())->map(fn (Redemption $r) => $r->toStaffArray())->values(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
            'summary' => $summary,
        ]);
    }
}
