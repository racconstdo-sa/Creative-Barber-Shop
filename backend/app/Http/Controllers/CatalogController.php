<?php

namespace App\Http\Controllers;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\GalleryItem;
use App\Models\Product;
use App\Models\Reward;
use App\Models\Service;
use App\Models\Setting;
use App\Services\SlotService;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;

class CatalogController extends Controller
{
    public function settings()
    {
        return response()->json([
            'data' => Setting::site(),
            'policies' => [
                // Seña en línea vigente (solo si además Recurrente está configurado).
                'deposit_cents' => app(\App\Services\DepositService::class)->requiredCents(),
                'cancellation_hours' => (int) config('booking.cancel_hours_before', 2),
                'same_day_lead_minutes' => (int) config('booking.same_day_lead_minutes', 20),
                'slot_minutes' => (int) config('loyalty.slot_minutes', 30),
                // Tienda: encendida desde el admin y con productos visibles.
                'shop_enabled' => Setting::shopEnabled(),
                'shop_available' => Setting::shopAvailable(),
            ],
        ]);
    }

    public function gallery()
    {
        $items = GalleryItem::where('is_active', true)->orderBy('sort')->orderBy('id')->get();

        return response()->json(['data' => $items->map->toPublicArray()->values()]);
    }

    public function services()
    {
        $services = Service::with('category')->where('is_active', true)->orderBy('sort')->get();
        $categories = \App\Models\ServiceCategory::where('is_active', true)->orderBy('sort')->orderBy('name')->get();

        return response()->json([
            'data' => $services->map->toPublicArray()->values(),
            'featured' => $services->where('is_featured', true)->map->toPublicArray()->values(),
            'categories' => $categories->map->toPublicArray()->values(),
        ]);
    }

    public function barbers()
    {
        $barbers = Barber::where('is_active', true)->orderBy('sort')->get();

        // Promedio de reseñas publicadas (una sola consulta para todos).
        $ratings = \App\Models\Review::where('is_published', true)
            ->whereNotNull('submitted_at')
            ->whereIn('barber_id', $barbers->pluck('id'))
            ->groupBy('barber_id')
            ->selectRaw('barber_id, AVG(rating) as avg_rating, COUNT(*) as total')
            ->get()
            ->keyBy('barber_id');

        return response()->json(['data' => $barbers->map(fn (Barber $barber) => $barber->toPublicArray() + [
            'rating_avg' => isset($ratings[$barber->id]) ? round((float) $ratings[$barber->id]->avg_rating, 1) : null,
            'rating_count' => isset($ratings[$barber->id]) ? (int) $ratings[$barber->id]->total : 0,
        ])->values()]);
    }

    public function products()
    {
        if (! Setting::shopEnabled()) {
            return response()->json(['data' => [], 'shop_enabled' => false]);
        }

        $products = Product::visible()->orderBy('sort')->orderBy('name')->get();

        return response()->json(['data' => $products->map->toPublicArray()->values(), 'shop_enabled' => true]);
    }

    public function rewards()
    {
        $rewards = Reward::where('is_active', true)->orderBy('sort')->get();

        return response()->json(['data' => $rewards->map->toPublicArray()->values()]);
    }

    public function availability(Request $request, Barber $barber, SlotService $slots)
    {
        $data = $request->validate([
            'date' => ['required', 'date_format:Y-m-d', 'after_or_equal:today'],
            'service_id' => ['required', 'integer', 'exists:services,id'],
        ]);

        $service = Service::where('is_active', true)->findOrFail($data['service_id']);
        $date = Carbon::createFromFormat('Y-m-d', $data['date'])->startOfDay();

        $available = $slots->slotsFor($barber, $service, $date);

        return response()->json([
            'date' => $date->toDateString(),
            'barber' => $barber->slug,
            'service' => $service->toPublicArray(),
            'slots' => $available,
            'is_open' => $barber->worksOn((int) $date->dayOfWeek),
            'work_days' => $barber->work_days,
        ]);
    }

    /**
     * Días con cupo para los próximos N días (para pintar el calendario).
     */
    public function calendar(Request $request, Barber $barber, SlotService $slots)
    {
        $data = $request->validate([
            'service_id' => ['required', 'integer', 'exists:services,id'],
            'days' => ['nullable', 'integer', 'min:1', 'max:60'],
        ]);

        $service = Service::findOrFail($data['service_id']);
        $days = (int) ($data['days'] ?? 21);
        $today = Carbon::today();

        $result = [];
        $closed = \App\Models\Closure::whereDate('date', '>=', $today->toDateString())
            ->whereDate('date', '<=', $today->copy()->addDays($days)->toDateString())
            ->get()->map(fn ($c) => $c->date->toDateString())->all();

        for ($i = 0; $i < $days; $i++) {
            $date = $today->copy()->addDays($i);

            $result[] = [
                'date' => $date->toDateString(),
                'weekday' => $date->dayOfWeek,
                'available' => count($slots->slotsFor($barber, $service, $date)) > 0,
                // Trabaja pero no quedan espacios: se puede anotar en la lista de espera.
                'works' => $barber->worksOn((int) $date->dayOfWeek) && ! in_array($date->toDateString(), $closed, true),
                'closed' => in_array($date->toDateString(), $closed, true),
            ];
        }

        return response()->json(['data' => $result]);
    }
}
