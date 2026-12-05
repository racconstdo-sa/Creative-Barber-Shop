<?php

namespace App\Http\Controllers\Admin;

use App\Models\Review;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ReviewController extends AdminController
{
    public function index(Request $request)
    {
        $data = $request->validate([
            'status' => ['nullable', 'in:all,published,unpublished'],
            'barber_id' => ['nullable', 'integer', 'exists:barbers,id'],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $base = Review::query()
            ->whereNotNull('submitted_at')
            ->when($data['barber_id'] ?? null, fn ($q, $id) => $q->where('barber_id', $id));

        // Cantidades por estado (con el filtro de barbero), para las pestañas.
        $published = (clone $base)->where('is_published', true)->count();
        $all = (clone $base)->count();

        $reviews = (clone $base)
            ->with(['barber:id,name,slug', 'service:id,name', 'appointment:id,code'])
            ->when(($data['status'] ?? 'all') === 'published', fn ($q) => $q->where('is_published', true))
            ->when(($data['status'] ?? 'all') === 'unpublished', fn ($q) => $q->where('is_published', false))
            ->latest('submitted_at')
            ->orderByDesc('id')
            ->paginate((int) ($data['per_page'] ?? 20));

        $byBarber = Review::query()
            ->join('barbers', 'barbers.id', '=', 'reviews.barber_id')
            ->whereNotNull('reviews.submitted_at')
            ->groupBy('reviews.barber_id', 'barbers.name')
            ->get(['reviews.barber_id', 'barbers.name', DB::raw('AVG(reviews.rating) as avg_rating'), DB::raw('COUNT(*) as total')])
            ->map(fn ($row) => [
                'barber_id' => (int) $row->barber_id,
                'barber_name' => $row->name,
                'avg_rating' => round((float) $row->avg_rating, 1),
                'total' => (int) $row->total,
            ])->values();

        return response()->json([
            'data' => collect($reviews->items())->map->toAdminArray()->values(),
            'meta' => [
                'current_page' => $reviews->currentPage(),
                'last_page' => $reviews->lastPage(),
                'per_page' => $reviews->perPage(),
                'total' => $reviews->total(),
            ],
            'summary' => ['all' => $all, 'published' => $published, 'unpublished' => $all - $published],
            'by_barber' => $byBarber,
            'pending_requests' => Review::whereNull('submitted_at')->where('requested_at', '>', now()->subDays(Review::LINK_DAYS))->count(),
        ]);
    }

    public function update(Request $request, Review $review)
    {
        $data = $request->validate(['is_published' => ['required', 'boolean']]);
        if ($review->submitted_at === null) {
            return response()->json(['message' => 'Esa reseña todavía no se completó.'], 422);
        }

        $review->update($data);
        $this->audit($request, $data['is_published'] ? 'review.published' : 'review.unpublished', 'review', $review->id, $review->customer_name);

        return response()->json([
            'message' => $data['is_published'] ? 'Reseña publicada en el sitio.' : 'Reseña oculta del sitio.',
            'review' => $review->fresh(['barber', 'service', 'appointment'])->toAdminArray(),
        ]);
    }
}
