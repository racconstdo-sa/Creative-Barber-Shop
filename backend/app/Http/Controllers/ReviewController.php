<?php

namespace App\Http\Controllers;

use App\Models\Review;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class ReviewController extends Controller
{
    /** Reseñas aprobadas para mostrar en el sitio. */
    public function index()
    {
        $reviews = Review::with(['barber:id,name,slug', 'service:id,name'])
            ->where('is_published', true)
            ->whereNotNull('submitted_at')
            ->latest('submitted_at')
            ->limit(12)
            ->get();

        return response()->json(['data' => $reviews->map->toPublicArray()->values()]);
    }

    /** Datos del turno para el formulario de la reseña (enlace privado). */
    public function show(string $token)
    {
        $review = Review::with(['barber:id,name,slug,photo_url', 'service:id,name', 'appointment:id,date'])
            ->where('token', $token)
            ->firstOrFail();

        return response()->json([
            'review' => [
                'first_name' => trim(explode(' ', $review->customer_name)[0]),
                'barber' => $review->barber ? ['name' => $review->barber->name, 'photo_url' => $review->barber->photo_url] : null,
                'service' => $review->service?->name,
                'date' => $review->appointment?->date?->toDateString(),
                'submitted' => $review->submitted_at !== null,
                'open' => $review->isOpen(),
                'rating' => $review->rating,
            ],
        ]);
    }

    public function submit(Request $request, string $token)
    {
        $data = $request->validate([
            'rating' => ['required', 'integer', 'between:1,5'],
            'comment' => ['nullable', 'string', 'max:600'],
        ]);

        $review = Review::where('token', $token)->firstOrFail();
        if (! $review->isOpen()) {
            throw ValidationException::withMessages([
                'rating' => $review->submitted_at ? 'Ya dejaste tu reseña. ¡Gracias!' : 'Este enlace ya venció.',
            ]);
        }

        $review->forceFill([
            'rating' => $data['rating'],
            'comment' => filled($data['comment'] ?? null) ? trim($data['comment']) : null,
            'submitted_at' => now(),
        ])->save();

        try {
            app(\App\Services\StaffAlertService::class)->reviewSubmitted($review);
        } catch (\Throwable $e) {
            report($e);
        }

        return response()->json(['message' => '¡Gracias! Tu opinión nos ayuda a mejorar.']);
    }
}
