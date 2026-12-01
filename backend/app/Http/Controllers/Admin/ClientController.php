<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\Order;
use App\Models\Redemption;
use App\Models\User;
use Illuminate\Http\Request;
use App\Services\NoShowService;

class ClientController extends Controller
{
    public function index(Request $request)
    {
        $validated = $request->validate([
            'q' => ['nullable', 'string', 'max:120'],
            'role' => ['nullable', 'in:client,barber,admin'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $query = User::query()
            ->withCount([
                'appointments',
                'orders',
                'appointments as completed_appointments_count' => function ($q) {
                    $q->where('status', Appointment::STATUS_COMPLETED);
                },
            ])
            ->withSum('loyaltyTransactions as points_balance', 'points')
            ->orderByDesc('id');

        if (!empty($validated['role'])) {
            $query->where('role', $validated['role']);
        } else {
            $query->where('role', User::ROLE_CLIENT);
        }

        if (!empty($validated['q'])) {
            $q = $validated['q'];
            $query->where(function ($inner) use ($q) {
                $inner->where('name', 'like', "%{$q}%")
                    ->orWhere('email', 'like', "%{$q}%")
                    ->orWhere('phone', 'like', "%{$q}%");
            });
        }

        $perPage = (int) ($validated['per_page'] ?? 30);
        $users = $query->paginate($perPage);

        $noShowCounts = app(NoShowService::class)->countsFor(
            $users->getCollection()->mapWithKeys(fn (User $u) => [$u->id => [$u->id, $u->phone]])->all()
        );
        $users->getCollection()->transform(fn (User $user) => $this->listPayload($user, $noShowCounts[$user->id] ?? 0));

        return response()->json([
            'data' => $users->items(),
            'meta' => [
                'current_page' => $users->currentPage(),
                'last_page' => $users->lastPage(),
                'per_page' => $users->perPage(),
                'total' => $users->total(),
            ],
        ]);
    }

    public function show(User $client)
    {
        $client->loadCount(['appointments', 'orders']);
        $pointsBalance = (int) $client->loyaltyTransactions()->sum('points');

        $appointments = $client->appointments()
            ->with(['service', 'barber'])
            ->orderByDesc('date')
            ->orderByDesc('start_time')
            ->limit(50)
            ->get()
            ->map(function (Appointment $appointment) {
                return [
                    'id' => $appointment->id,
                    'code' => $appointment->code,
                    'status' => $appointment->status,
                    'date' => $appointment->date?->toDateString(),
                    'start_time' => substr((string) $appointment->start_time, 0, 5),
                    'end_time' => substr((string) $appointment->end_time, 0, 5),
                    'price_cents' => $appointment->price_cents,
                    'points_awarded' => $appointment->points_awarded,
                    'points_expected' => $appointment->points_expected,
                    'checked_in_at' => $appointment->checked_in_at?->toIso8601String(),
                    'notes' => $appointment->notes,
                    'service' => $appointment->service?->toPublicArray(),
                    'barber' => $appointment->barber?->toPublicArray(),
                ];
            })->values();

        $orders = $client->orders()
            ->with('items')
            ->latest()
            ->limit(30)
            ->get()
            ->map->toAdminArray()
            ->values();

        $transactions = $client->loyaltyTransactions()
            ->latest()
            ->limit(50)
            ->get()
            ->map->toPublicArray()
            ->values();

        $redemptions = $client->redemptions()
            ->with('reward')
            ->latest()
            ->limit(30)
            ->get()
            ->map(function (Redemption $redemption) {
                return array_merge($redemption->toPublicArray(), [
                    'id' => $redemption->id,
                    'created_at' => $redemption->created_at?->toIso8601String(),
                ]);
            })->values();

        $stats = [
            'appointments' => (int) $client->appointments_count,
            'completed_appointments' => (int) $client->appointments()->where('status', Appointment::STATUS_COMPLETED)->count(),
            'orders' => (int) $client->orders_count,
            'total_spent_cents' => (int) $client->appointments()->where('status', Appointment::STATUS_COMPLETED)->sum('price_cents')
                + (int) $client->orders()->whereIn('status', [Order::STATUS_PENDING, Order::STATUS_READY, Order::STATUS_DELIVERED])->sum('total_cents'),
            'no_shows' => app(NoShowService::class)->countFor($client->id, $client->phone),
            'no_show_blocked' => app(NoShowService::class)->isBlocked($client->id, $client->phone),
            'last_visit' => optional($client->appointments()->where('status', Appointment::STATUS_COMPLETED)->latest('date')->first())->date?->toDateString(),
        ];

        return response()->json([
            'client' => [
                'id' => $client->id,
                'name' => $client->name,
                'email' => $client->email,
                'phone' => $client->phone,
                'role' => $client->role,
                'barber_id' => $client->barber_id,
                'created_at' => $client->created_at?->toIso8601String(),
                'points_balance' => $pointsBalance,
            ],
            'stats' => $stats,
            'appointments' => $appointments,
            'orders' => $orders,
            'transactions' => $transactions,
            'redemptions' => $redemptions,
        ]);
    }

    private function listPayload(User $user, int $noShows): array
    {
        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'phone' => $user->phone,
            'role' => $user->role,
            'created_at' => $user->created_at?->toIso8601String(),
            'points_balance' => (int) ($user->points_balance ?? 0),
            'appointments_count' => (int) ($user->appointments_count ?? 0),
            'completed_appointments_count' => (int) ($user->completed_appointments_count ?? 0),
            'orders_count' => (int) ($user->orders_count ?? 0),
            'no_show_count' => $noShows,
        ];
    }
}
