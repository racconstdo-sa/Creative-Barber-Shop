<?php

namespace App\Http\Controllers\Admin;

use App\Models\Appointment;
use App\Models\Order;
use App\Models\Product;
use App\Models\Service;
use App\Models\User;
use App\Support\Phone;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

/**
 * GET /api/admin/search?q=… — buscador global del panel de administración.
 *
 * Busca en clientes, citas, pedidos, productos, servicios y usuarios a la vez, para
 * no tener que revisar pestaña por pestaña. Cada grupo solo aparece si el usuario
 * tiene el permiso de esa pestaña, y trae como máximo LIMIT resultados.
 */
class SearchController extends AdminController
{
    private const LIMIT = 5;

    public function __invoke(Request $request)
    {
        $data = $request->validate([
            'q' => ['required', 'string', 'min:2', 'max:80'],
        ]);

        $user = $request->user();
        // "%" haría coincidir todo; "_" se deja (coincide consigo mismo y con cualquier letra).
        $term = trim(str_replace('%', '', $data['q']));
        if (mb_strlen($term) < 2) {
            return response()->json(['query' => $data['q'], 'groups' => []]);
        }

        $like = "%{$term}%";
        // Los teléfonos se guardan como "+502 5555 0004": se compara sin espacios para
        // que "55550004" o "5555 0004" también encuentren.
        $digits = preg_replace('/\D+/', '', $term);
        $phoneLike = strlen($digits) >= 4 ? '%'.$digits.'%' : null;

        $groups = [];

        if ($user->hasPermission('clients.view')) {
            $groups[] = $this->group('clients', 'Clientes', 'clients',
                User::query()->where('role', User::ROLE_CLIENT)
                    ->where(fn (Builder $q) => $this->matchPerson($q, $like, $phoneLike, 'name', 'email', 'phone')
                        ->orWhere('member_code', 'like', $like))
                    ->orderBy('name'),
                fn (User $u) => [
                    'id' => $u->id,
                    'title' => $u->name,
                    'subtitle' => $this->join([$u->email, Phone::format($u->phone)]),
                    'badge' => $u->member_code,
                ]);
        }

        if ($user->hasPermission('appointments.manage')) {
            $groups[] = $this->group('appointments', 'Citas', 'appointments',
                Appointment::query()->with(['service:id,name', 'barber:id,name'])
                    ->where(fn (Builder $q) => $this->matchPerson($q, $like, $phoneLike, 'customer_name', 'customer_email', 'customer_phone')
                        ->orWhere('code', 'like', $like))
                    ->orderByDesc('date')->orderByDesc('start_time'),
                fn (Appointment $a) => [
                    'id' => $a->id,
                    'code' => $a->code,
                    'title' => $a->customer_name,
                    'subtitle' => $this->join([
                        $a->code,
                        $a->date?->format('d/m/Y').' '.substr((string) $a->start_time, 0, 5),
                        $a->service?->name,
                        $a->barber?->name,
                    ]),
                    'badge' => $a->status,
                ]);
        }

        if ($user->hasPermission('orders.manage')) {
            $groups[] = $this->group('orders', 'Pedidos', 'orders',
                Order::query()
                    ->where(fn (Builder $q) => $this->matchPerson($q, $like, $phoneLike, 'customer_name', 'customer_email', 'customer_phone')
                        ->orWhere('code', 'like', $like))
                    ->latest(),
                fn (Order $o) => [
                    'id' => $o->id,
                    'code' => $o->code,
                    'title' => $o->customer_name,
                    'subtitle' => $this->join([$o->code, 'Q'.number_format($o->total_cents / 100, 2), $o->created_at?->format('d/m/Y')]),
                    'badge' => $o->status,
                ]);
        }

        if ($user->hasPermission('catalog.manage')) {
            $groups[] = $this->group('products', 'Productos', 'shop',
                Product::query()
                    ->where(fn (Builder $q) => $q->where('name', 'like', $like)
                        ->orWhere('sku', 'like', $like)
                        ->orWhere('supplier', 'like', $like)
                        ->orWhere('category', 'like', $like))
                    // Los archivados al final: siguen apareciendo para poder restaurarlos.
                    ->orderByRaw('archived_at IS NOT NULL')->orderBy('name'),
                fn (Product $p) => [
                    'id' => $p->id,
                    'title' => $p->name,
                    'subtitle' => $this->join([$p->sku, $p->category, 'Q'.number_format($p->price_cents / 100, 2), "stock {$p->stock}"]),
                    'badge' => $p->archived_at ? 'archived' : (! $p->is_active ? 'hidden' : null),
                ]);

            $groups[] = $this->group('services', 'Servicios', 'services',
                Service::query()->with('category:id,name')
                    ->where(fn (Builder $q) => $q->where('name', 'like', $like)
                        ->orWhere('description', 'like', $like)
                        ->orWhereHas('category', fn (Builder $c) => $c->where('name', 'like', $like)))
                    ->orderBy('name'),
                fn (Service $s) => [
                    'id' => $s->id,
                    'title' => $s->name,
                    'subtitle' => $this->join([$s->category?->name, "{$s->duration_min} min", 'Q'.number_format($s->price_cents / 100, 2)]),
                    'badge' => $s->is_active ? null : 'hidden',
                ]);
        }

        if ($user->hasPermission('users.manage')) {
            $groups[] = $this->group('users', 'Usuarios', 'users',
                User::query()
                    ->where(fn (Builder $q) => $this->matchPerson($q, $like, $phoneLike, 'name', 'email', 'phone'))
                    ->orderBy('name'),
                fn (User $u) => [
                    'id' => $u->id,
                    'title' => $u->name,
                    'subtitle' => $this->join([$u->email, Phone::format($u->phone)]),
                    'badge' => $u->role,
                    'email' => $u->email,
                ]);
        }

        return response()->json([
            'query' => $data['q'],
            'groups' => array_values(array_filter($groups, fn ($g) => $g['items'] !== [])),
        ]);
    }

    /** Nombre, correo o teléfono (también solo con los dígitos del teléfono). */
    private function matchPerson(Builder $q, string $like, ?string $phoneLike, string $name, string $email, string $phone): Builder
    {
        $q->where($name, 'like', $like)
            ->orWhere($email, 'like', $like)
            ->orWhere($phone, 'like', $like);

        if ($phoneLike) {
            $q->orWhereRaw("REPLACE(REPLACE({$phone}, ' ', ''), '-', '') LIKE ?", [$phoneLike]);
        }

        return $q;
    }

    private function group(string $type, string $label, string $tab, Builder $query, callable $map): array
    {
        // Uno de más para saber si hay otros resultados además de los que se muestran.
        $rows = $query->limit(self::LIMIT + 1)->get();

        return [
            'type' => $type,
            'label' => $label,
            'tab' => $tab,
            'items' => $rows->take(self::LIMIT)->map($map)->values()->all(),
            'has_more' => $rows->count() > self::LIMIT,
        ];
    }

    private function join(array $parts): string
    {
        return implode(' · ', array_filter(array_map(fn ($p) => is_string($p) ? trim($p) : $p, $parts), fn ($p) => $p !== null && $p !== ''));
    }
}
