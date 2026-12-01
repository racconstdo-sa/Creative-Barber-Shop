<?php

namespace App\Http\Controllers\Admin;

use App\Models\WaitlistEntry;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

class WaitlistController extends AdminController
{
    public function index(Request $request)
    {
        $data = $request->validate([
            'date' => ['nullable', 'date_format:Y-m-d'],
            'status' => ['nullable', 'in:waiting,notified,expired,cancelled'],
        ]);

        $entries = WaitlistEntry::with(['service:id,name', 'barber:id,name'])
            ->when($data['date'] ?? null, fn ($q, $date) => $q->whereDate('date', $date))
            ->when(! isset($data['date']), fn ($q) => $q->whereDate('date', '>=', Carbon::today()->toDateString()))
            ->when($data['status'] ?? null, fn ($q, $status) => $q->where('status', $status))
            ->orderBy('date')
            ->orderBy('id')
            ->limit(200)
            ->get();

        return response()->json(['data' => $entries->map->toAdminArray()->values()]);
    }

    public function destroy(Request $request, WaitlistEntry $entry)
    {
        $entry->update(['status' => WaitlistEntry::STATUS_CANCELLED]);
        $this->audit($request, 'waitlist.cancelled', 'waitlist', $entry->id, $entry->customer_name);

        return response()->json(['message' => 'Quitado de la lista de espera.']);
    }
}
