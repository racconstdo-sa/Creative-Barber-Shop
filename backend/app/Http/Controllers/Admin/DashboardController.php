<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\LoyaltyTransaction;
use App\Models\Order;
use App\Models\Product;
use App\Models\Redemption;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\Request;

class DashboardController extends Controller
{
    public function show(Request $request)
    {
        $today = Carbon::today(config('app.timezone'))->toDateString();
        $weekStart = Carbon::today(config('app.timezone'))->startOfWeek()->toDateString();
        $weekEnd = Carbon::today(config('app.timezone'))->endOfWeek()->toDateString();

        $todayAppointments = Appointment::whereDate('date', $today);
        $weekAppointments = Appointment::whereBetween('date', [$weekStart, $weekEnd]);

        $appointmentsToday = [
            'total' => (clone $todayAppointments)->count(),
            'pending' => (clone $todayAppointments)->where('status', Appointment::STATUS_PENDING)->count(),
            'confirmed' => (clone $todayAppointments)->where('status', Appointment::STATUS_CONFIRMED)->count(),
            'completed' => (clone $todayAppointments)->where('status', Appointment::STATUS_COMPLETED)->count(),
            'cancelled' => (clone $todayAppointments)->where('status', Appointment::STATUS_CANCELLED)->count(),
            'no_show' => (clone $todayAppointments)->where('status', Appointment::STATUS_NO_SHOW)->count(),
        ];

        $appointmentsWeek = [
            'total' => (clone $weekAppointments)->count(),
            'completed' => (clone $weekAppointments)->where('status', Appointment::STATUS_COMPLETED)->count(),
            'cancelled' => (clone $weekAppointments)->where('status', Appointment::STATUS_CANCELLED)->count(),
            'no_show' => (clone $weekAppointments)->where('status', Appointment::STATUS_NO_SHOW)->count(),
        ];

        $revenueTodayCents = (int) (clone $todayAppointments)
            ->where('status', Appointment::STATUS_COMPLETED)
            ->sum('price_cents');
        $revenueWeekCents = (int) (clone $weekAppointments)
            ->where('status', Appointment::STATUS_COMPLETED)
            ->sum('price_cents');

        $pointsAwardedToday = (int) LoyaltyTransaction::whereDate('created_at', $today)
            ->where('points', '>', 0)
            ->sum('points');
        $pointsAwardedWeek = (int) LoyaltyTransaction::whereDate('created_at', '>=', $weekStart)
            ->whereDate('created_at', '<=', $weekEnd)
            ->where('points', '>', 0)
            ->sum('points');
        $pointsRedeemedWeek = (int) abs(LoyaltyTransaction::whereDate('created_at', '>=', $weekStart)
            ->whereDate('created_at', '<=', $weekEnd)
            ->where('points', '<', 0)
            ->sum('points'));

        $orderCounts = [
            'pending' => Order::where('status', Order::STATUS_PENDING)->count(),
            'ready' => Order::where('status', Order::STATUS_READY)->count(),
            'delivered' => Order::where('status', Order::STATUS_DELIVERED)->count(),
            'cancelled' => Order::where('status', Order::STATUS_CANCELLED)->count(),
        ];

        // Mismo criterio que Tienda, Reportes y el aviso al equipo: el punto de reorden de cada producto.
        $lowStockProducts = Product::where('is_active', true)
            ->whereNull('archived_at')
            ->whereColumn('stock', '<=', 'reorder_point')
            ->orderBy('stock')
            ->orderBy('name')
            ->limit(20)
            ->get()
            ->map->toAdminArray()
            ->values();

        $priceAlerts = Product::withPriceAlert()
            ->orderBy('name')
            ->limit(20)
            ->get()
            ->map->toAdminArray()
            ->values();

        $pendingOrders = Order::with('items')
            ->whereIn('status', [Order::STATUS_PENDING, Order::STATUS_READY])
            ->latest()
            ->limit(10)
            ->get()
            ->map->toAdminArray()
            ->values();

        $redemptionsPending = Redemption::where('status', 'pending')->count();
        $clientsCount = User::where('role', User::ROLE_CLIENT)->count();

        $upcomingToday = Appointment::with(['service', 'barber', 'user'])
            ->whereDate('date', $today)
            ->whereIn('status', [Appointment::STATUS_PENDING, Appointment::STATUS_CONFIRMED])
            ->orderBy('start_time')
            ->limit(15)
            ->get()
            ->map(fn (Appointment $appointment) => $this->appointmentPayload($appointment))
            ->values();

        $recentCheckins = Appointment::with(['service', 'barber', 'user'])
            ->whereDate('date', $today)
            ->where('status', Appointment::STATUS_COMPLETED)
            ->orderByDesc('checked_in_at')
            ->limit(10)
            ->get()
            ->map(fn (Appointment $appointment) => $this->appointmentPayload($appointment))
            ->values();

        return response()->json([
            'date' => $today,
            'week' => ['start' => $weekStart, 'end' => $weekEnd],
            'kpis' => [
                'appointments_today' => $appointmentsToday,
                'appointments_week' => $appointmentsWeek,
                'revenue_today_cents' => $revenueTodayCents,
                'revenue_week_cents' => $revenueWeekCents,
                'points_awarded_today' => $pointsAwardedToday,
                'points_awarded_week' => $pointsAwardedWeek,
                'points_redeemed_week' => $pointsRedeemedWeek,
                'orders' => $orderCounts,
                'redemptions_pending' => $redemptionsPending,
                'clients' => $clientsCount,
            ],
            'alerts' => [
                'low_stock' => $lowStockProducts,
                'price_alerts' => $priceAlerts,
                'pending_orders' => $pendingOrders,
            ],
            'today' => [
                'upcoming' => $upcomingToday,
                'recent_checkins' => $recentCheckins,
            ],
        ]);
    }

    private function appointmentPayload(Appointment $appointment): array
    {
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
            'customer_name' => $appointment->customer_name,
            'customer_phone' => $appointment->customer_phone,
            'customer_email' => $appointment->customer_email,
            'notes' => $appointment->notes,
            'user_id' => $appointment->user_id,
            'service' => $appointment->service?->toPublicArray(),
            'barber' => $appointment->barber?->toPublicArray(),
        ];
    }
}
