<?php

namespace App\Http\Controllers\Admin;

use App\Models\CustomerPackage;
use App\Models\GiftCard;
use App\Models\Package;
use App\Models\User;
use App\Services\CashService;
use Illuminate\Http\Request;

/** Paquetes (definición y venta) y tarjetas de regalo. */
class PackageController extends AdminController
{
    public function index()
    {
        return response()->json([
            'data' => Package::with('service:id,name')->orderByDesc('is_active')->orderBy('name')->get()->map->toArrayForAdmin()->values(),
        ]);
    }

    public function store(Request $request)
    {
        $package = Package::create($this->validated($request));
        $this->audit($request, 'package.created', 'package', $package->id, $package->name, null, $package->toArrayForAdmin());

        return response()->json(['message' => 'Paquete creado.', 'data' => $package->load('service')->toArrayForAdmin()], 201);
    }

    public function update(Request $request, Package $package)
    {
        $before = $package->toArrayForAdmin();
        $package->update($this->validated($request));
        $this->audit($request, 'package.updated', 'package', $package->id, $package->name, $before, $package->toArrayForAdmin());

        return response()->json(['message' => 'Paquete actualizado.', 'data' => $package->fresh('service')->toArrayForAdmin()]);
    }

    private function validated(Request $request): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:90'],
            'description' => ['nullable', 'string', 'max:300'],
            'service_id' => ['nullable', 'integer', 'exists:services,id'],
            'sessions' => ['required', 'integer', 'min:1', 'max:100'],
            'price_cents' => ['required', 'integer', 'min:0', 'max:10000000'],
            'validity_days' => ['required', 'integer', 'min:0', 'max:730'],
            'is_active' => ['sometimes', 'boolean'],
        ]);
    }

    // ---- Ventas (permiso cash.manage) -----------------------------------

    public function customerPackages(Request $request)
    {
        $data = $request->validate(['user_id' => ['nullable', 'integer', 'exists:users,id']]);

        $rows = CustomerPackage::with(['user:id,name,email', 'service:id,name'])
            ->when($data['user_id'] ?? null, fn ($q, $id) => $q->where('user_id', $id))
            ->latest()
            ->limit(100)
            ->get()
            ->map(fn (CustomerPackage $p) => $p->toPublicArray() + [
                'client' => $p->user ? ['id' => $p->user->id, 'name' => $p->user->name, 'email' => $p->user->email] : null,
                'price_paid_cents' => $p->price_paid_cents,
                'created_at' => $p->created_at?->toIso8601String(),
            ]);

        return response()->json(['data' => $rows->values()]);
    }

    public function sell(Request $request, CashService $cash)
    {
        $data = $request->validate([
            'package_id' => ['required', 'integer', 'exists:packages,id'],
            'client_email' => ['required', 'email'],
            'payment_method' => ['required', 'in:cash,card,transfer'],
        ]);

        $package = Package::where('is_active', true)->findOrFail($data['package_id']);
        $client = User::where('email', strtolower(trim($data['client_email'])))->first();
        if (! $client) {
            return response()->json(['message' => 'No hay ninguna cuenta con ese correo. El cliente tiene que registrarse primero.'], 422);
        }

        $sold = $cash->sellPackage($client, $package, $data['payment_method'], $request->user());
        $this->audit($request, 'package.sold', 'customer_package', $sold->id, $sold->code, null, $sold->toPublicArray() + ['client' => $client->email]);

        return response()->json([
            'message' => "Paquete vendido a {$client->name}: {$sold->sessions_total} sesiones ({$sold->code}).",
            'data' => $sold->toPublicArray(),
        ], 201);
    }

    public function giftCards()
    {
        return response()->json(['data' => GiftCard::latest()->limit(100)->get()->map->toAdminArray()->values()]);
    }

    public function sellGiftCard(Request $request)
    {
        $data = $request->validate([
            'amount_cents' => ['required', 'integer', 'min:1000', 'max:10000000'],
            'purchaser_name' => ['nullable', 'string', 'max:120'],
            'recipient_name' => ['nullable', 'string', 'max:120'],
            'message' => ['nullable', 'string', 'max:300'],
            'validity_days' => ['nullable', 'integer', 'min:0', 'max:1095'],
            'payment_method' => ['required', 'in:cash,card,transfer'],
        ]);

        $days = (int) ($data['validity_days'] ?? 365);
        $card = GiftCard::create([
            'initial_cents' => $data['amount_cents'],
            'balance_cents' => $data['amount_cents'],
            'purchaser_name' => $data['purchaser_name'] ?? null,
            'recipient_name' => $data['recipient_name'] ?? null,
            'message' => $data['message'] ?? null,
            'payment_method' => $data['payment_method'],
            'expires_at' => $days > 0 ? now()->addDays($days)->endOfDay() : null,
            'sold_by' => $request->user()->id,
        ]);
        $this->audit($request, 'gift_card.sold', 'gift_card', $card->id, $card->code, null, $card->toAdminArray());

        return response()->json(['message' => "Tarjeta de regalo {$card->code} creada.", 'data' => $card->toAdminArray()], 201);
    }
}
