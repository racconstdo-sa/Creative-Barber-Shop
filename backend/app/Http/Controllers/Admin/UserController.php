<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\RolePermission;
use App\Models\User;
use App\Models\UserPermissionOverride;
use App\Services\AuditService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class UserController extends Controller
{
    public function index(Request $request)
    {
        $validated = $request->validate([
            'q' => ['nullable', 'string', 'max:120'],
            // "staff" = todo el equipo (cualquier rol menos cliente).
            'role' => ['nullable', Rule::in(['staff', User::ROLE_CLIENT, User::ROLE_BARBER, User::ROLE_RECEPTIONIST, User::ROLE_ADMIN])],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $base = User::query();
        if (!empty($validated['q'])) {
            $q = '%' . addcslashes($validated['q'], '%_\\') . '%';
            $base->where(function ($inner) use ($q) {
                $inner->where('name', 'like', $q)->orWhere('email', 'like', $q)->orWhere('phone', 'like', $q);
            });
        }

        // Cantidades por rol con la misma búsqueda, para las pestañas de filtro.
        $byRole = (clone $base)->selectRaw('role, COUNT(*) as total')->groupBy('role')->pluck('total', 'role');
        $summary = ['all' => (int) $byRole->sum()];
        foreach ([User::ROLE_ADMIN, User::ROLE_RECEPTIONIST, User::ROLE_BARBER, User::ROLE_CLIENT] as $role) {
            $summary[$role] = (int) ($byRole[$role] ?? 0);
        }
        $summary['staff'] = $summary['all'] - $summary[User::ROLE_CLIENT];

        $query = (clone $base)->with('barber')->orderBy('name')->orderBy('id');
        $role = $validated['role'] ?? null;
        if ($role === 'staff') {
            $query->where('role', '!=', User::ROLE_CLIENT);
        } elseif ($role) {
            $query->where('role', $role);
        }

        $page = $query->paginate((int) ($validated['per_page'] ?? 30));

        return response()->json([
            'data' => collect($page->items())->map(fn (User $u) => $this->userPayload($u))->values(),
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
            ],
            'summary' => $summary,
        ]);
    }

    public function update(Request $request, User $user)
    {
        $data = $request->validate([
            'role' => ['required', Rule::in([User::ROLE_CLIENT, User::ROLE_BARBER, User::ROLE_RECEPTIONIST, User::ROLE_ADMIN])],
        ]);

        if ($denied = $this->guardAdminOnly($request, $user, $data['role'] === User::ROLE_ADMIN)) {
            return $denied;
        }

        if ($request->user()->id === $user->id && $data['role'] !== User::ROLE_ADMIN) {
            return response()->json(['message' => 'No podés quitarte tu propio rol de administrador.'], 422);
        }

        $before = ['role' => $user->role];
        $user->update(['role' => $data['role']]);
        $user->flushPermissionCache();
        app(AuditService::class)->log($request->user(), 'user.role_updated', 'user', $user->id, $user->name, $before, ['role' => $user->role], null, $request);

        return response()->json(['message' => 'Rol actualizado.', 'user' => $this->userPayload($user->fresh())]);
    }

    /**
     * Vincula la cuenta con un perfil de barbero (Admin > Equipo) para que en
     * /panel vea y valide solo su agenda. barber_id null la desvincula.
     */
    public function updateBarber(Request $request, User $user)
    {
        $data = $request->validate([
            'barber_id' => ['present', 'nullable', 'integer', 'exists:barbers,id'],
        ]);

        if ($denied = $this->guardAdminOnly($request, $user, false)) {
            return $denied;
        }

        if ($data['barber_id']) {
            $taken = User::where('barber_id', $data['barber_id'])->where('id', '!=', $user->id)->first();
            if ($taken) {
                return response()->json([
                    'message' => "Ese barbero ya está vinculado a la cuenta de {$taken->name} ({$taken->email}). Desvinculala primero.",
                ], 422);
            }
        }

        $before = ['barber_id' => $user->barber_id];
        $user->forceFill(['barber_id' => $data['barber_id']])->save();
        app(AuditService::class)->log($request->user(), 'user.barber_linked', 'user', $user->id, $user->name, $before, ['barber_id' => $user->barber_id], null, $request);

        return response()->json([
            'message' => $user->barber_id ? 'Cuenta vinculada al barbero.' : 'Cuenta desvinculada del barbero.',
            'user' => $this->userPayload($user->fresh()),
        ]);
    }

    public function permissions()
    {
        $all = config('permissions.all', []);
        $roles = [];
        foreach ([User::ROLE_ADMIN, User::ROLE_RECEPTIONIST, User::ROLE_BARBER, User::ROLE_CLIENT] as $role) {
            $roles[$role] = RolePermission::where('role', $role)->pluck('permission')->values()->all();
        }
        return response()->json(['all' => $all, 'roles' => $roles]);
    }

    public function updateRolePermissions(Request $request)
    {
        $data = $request->validate([
            'role' => ['required', Rule::in([User::ROLE_ADMIN, User::ROLE_RECEPTIONIST, User::ROLE_BARBER, User::ROLE_CLIENT])],
            'permissions' => ['present', 'array'],
            // '*' = acceso total; no figura en permissions.all porque no es un permiso puntual.
            'permissions.*' => ['string', Rule::in(['*', ...array_keys(config('permissions.all', []))])],
        ]);
        if (! $this->actorIsAdmin($request) && ($data['role'] === User::ROLE_ADMIN || in_array('*', $data['permissions'], true))) {
            return response()->json(['message' => 'Solo un administrador puede cambiar el rol admin o dar acceso total.'], 403);
        }
        if (! $this->actorIsAdmin($request) && $data['role'] === $request->user()->role) {
            return response()->json(['message' => 'No podés cambiar los permisos de tu propio rol.'], 403);
        }
        if ($data['role'] === User::ROLE_ADMIN && !in_array('*', $data['permissions'], true)) {
            return response()->json(['message' => 'El rol admin debe conservar acceso total (*).'], 422);
        }
        $before = RolePermission::where('role', $data['role'])->pluck('permission')->values()->all();
        DB::transaction(function () use ($data) {
            RolePermission::where('role', $data['role'])->delete();
            $rows = collect($data['permissions'])->unique()->values()->map(fn ($p) => [
                'role' => $data['role'], 'permission' => $p, 'created_at' => now(), 'updated_at' => now(),
            ])->all();
            if ($rows) RolePermission::insert($rows);
        });
        app(AuditService::class)->log($request->user(), 'role.permissions_updated', 'role', null, $data['role'], ['permissions' => $before], ['permissions' => array_values($data['permissions'])], null, $request);
        return response()->json(['message' => 'Permisos del rol actualizados.']);
    }

    public function updateOverrides(Request $request, User $user)
    {
        $data = $request->validate([
            'overrides' => ['present', 'array'],
            'overrides.*.permission' => ['required', 'string', Rule::in(array_keys(config('permissions.all', [])))],
            'overrides.*.allowed' => ['required', 'boolean'],
        ]);
        if ($denied = $this->guardAdminOnly($request, $user, false)) {
            return $denied;
        }
        if (! $this->actorIsAdmin($request) && $request->user()->id === $user->id) {
            return response()->json(['message' => 'No podés cambiar tus propios permisos.'], 403);
        }

        $before = UserPermissionOverride::where('user_id', $user->id)->get(['permission','allowed'])->map(fn($o)=>['permission'=>$o->permission,'allowed'=>(bool)$o->allowed])->values()->all();
        DB::transaction(function () use ($user, $data) {
            UserPermissionOverride::where('user_id', $user->id)->delete();
            foreach ($data['overrides'] as $ov) {
                UserPermissionOverride::create(['user_id' => $user->id, 'permission' => $ov['permission'], 'allowed' => $ov['allowed']]);
            }
        });
        $user->flushPermissionCache();
        app(AuditService::class)->log($request->user(), 'user.permissions_updated', 'user', $user->id, $user->name, ['overrides' => $before], ['overrides' => $data['overrides']], null, $request);
        return response()->json(['message' => 'Permisos del usuario actualizados.', 'user' => $this->userPayload($user->fresh())]);
    }

    private function actorIsAdmin(Request $request): bool
    {
        return $request->user()->role === User::ROLE_ADMIN;
    }

    /**
     * Quien no es admin (p. ej. recepción con users.manage) no puede tocar cuentas
     * de administradores ni ascender a nadie a admin: si pudiera, se daría acceso total.
     */
    private function guardAdminOnly(Request $request, User $target, bool $grantsAdmin)
    {
        if ($this->actorIsAdmin($request)) {
            return null;
        }
        if ($target->role === User::ROLE_ADMIN || $grantsAdmin) {
            return response()->json(['message' => 'Solo un administrador puede gestionar cuentas de administrador.'], 403);
        }

        return null;
    }

    private function userPayload(User $u): array
    {
        $overrides = UserPermissionOverride::where('user_id', $u->id)->get(['permission','allowed'])
            ->map(fn($o)=>['permission'=>$o->permission,'allowed'=>(bool)$o->allowed])->values()->all();
        return [
            'id' => $u->id,
            'name' => $u->name,
            'email' => $u->email,
            'phone' => $u->phone,
            'role' => $u->role,
            'barber_id' => $u->barber_id,
            'barber_name' => $u->barber?->name,
            'permissions' => $u->permissions(),
            'overrides' => $overrides,
            'created_at' => $u->created_at?->toIso8601String(),
        ];
    }
}
