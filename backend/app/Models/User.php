<?php

namespace App\Models;

use App\Support\Phone;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable implements MustVerifyEmail
{
    use HasApiTokens, HasFactory, Notifiable;

    const ROLE_CLIENT = 'client';
    const ROLE_BARBER = 'barber';
    const ROLE_RECEPTIONIST = 'receptionist';
    const ROLE_ADMIN = 'admin';

    protected $fillable = [
        'name',
        'email',
        'phone',
        'role',
        'barber_id',
        'password',
        'google_id',
        'comeback_reminders',
        'barber_alerts',
        'marketing_opt_out',
        'birthday',
    ];

    protected $hidden = [
        'password',
        'remember_token',
    ];

    /** Siempre "+502 XXXX XXXX" al guardar. */
    protected function phone(): Attribute
    {
        return Attribute::make(set: fn (?string $value) => Phone::format($value));
    }

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'comeback_reminders' => 'boolean',
            'barber_alerts' => 'boolean',
            'marketing_opt_out' => 'boolean',
            'birthday' => 'date',
        ];
    }

    protected static function booted(): void
    {
        // Cada cliente nace con su QR de identificación.
        static::creating(function (self $user) {
            if (($user->role ?? self::ROLE_CLIENT) === self::ROLE_CLIENT && blank($user->member_code)) {
                $user->member_code = self::newMemberCode();
            }
        });
    }

    /** Código del QR de cliente: PREFIJO-C-XXXXXXXX (sin 0/O/1/I para que se pueda dictar). */
    public static function newMemberCode(): string
    {
        $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        do {
            $random = '';
            for ($i = 0; $i < 8; $i++) {
                $random .= $alphabet[random_int(0, strlen($alphabet) - 1)];
            }
            $code = Setting::codePrefix().'-C-'.$random;
        } while (self::where('member_code', $code)->exists());

        return $code;
    }

    /** QR de cliente (lo genera si faltaba, p. ej. una cuenta que pasó a ser de cliente). Null para el equipo. */
    public function ensureMemberCode(): ?string
    {
        if ($this->isStaff()) {
            return null;
        }
        if (blank($this->member_code)) {
            $this->forceFill(['member_code' => self::newMemberCode()])->save();
        }

        return $this->member_code;
    }

    public function barber()
    {
        return $this->belongsTo(Barber::class);
    }

    public function appointments()
    {
        return $this->hasMany(Appointment::class);
    }

    public function orders()
    {
        return $this->hasMany(Order::class);
    }

    public function loyaltyTransactions()
    {
        return $this->hasMany(LoyaltyTransaction::class);
    }

    public function redemptions()
    {
        return $this->hasMany(Redemption::class);
    }

    public function pointsBalance(): int
    {
        return (int) $this->loyaltyTransactions()->sum('points');
    }

    /**
     * Cuenta de cliente que corresponde a los datos de un turno: primero por correo y, si no,
     * por teléfono (últimos 8 dígitos). Si el teléfono coincide con más de una cuenta no se
     * adivina: devuelve null. Solo cuentas de cliente (nunca del equipo).
     */
    public static function clientFor(?string $email, ?string $phone): ?self
    {
        $email = mb_strtolower(trim((string) $email));
        if ($email !== '') {
            $byEmail = self::where('role', self::ROLE_CLIENT)->whereRaw('LOWER(email) = ?', [$email])->first();
            if ($byEmail) {
                return $byEmail;
            }
        }

        $key = Appointment::phoneKey($phone);
        if ($key === null || strlen($key) < 8) {
            return null;
        }
        $matches = self::where('role', self::ROLE_CLIENT)
            ->where('phone', 'like', '%'.substr($key, -4).'%')
            ->get()
            ->filter(fn (self $user) => Appointment::phoneKey($user->phone) === $key);

        return $matches->count() === 1 ? $matches->first() : null;
    }

    public function isStaff(): bool
    {
        return $this->role !== self::ROLE_CLIENT;
    }

    public function isBarber(): bool
    {
        return in_array($this->role, [self::ROLE_BARBER, self::ROLE_ADMIN], true);
    }

    public function permissionOverrides()
    {
        return $this->hasMany(UserPermissionOverride::class);
    }

    /**
     * Permisos resueltos en memoria (no es un atributo de Eloquent, para que
     * nunca se intente guardar como columna ni salga en toArray()).
     */
    protected ?array $resolvedPermissions = null;

    public function flushPermissionCache(): void
    {
        $this->resolvedPermissions = null;
    }

    public function permissions(): array
    {
        if ($this->resolvedPermissions !== null) {
            return $this->resolvedPermissions;
        }

        $role = (string) $this->role;
        $perms = [];
        try {
            $perms = \Illuminate\Support\Facades\DB::table('role_permissions')->where('role', $role)->pluck('permission')->all();
        } catch (\Throwable $e) {
            $perms = [];
        }
        // Los permisos por defecto de config/permissions.php solo se usan si la tabla
        // nunca se sembró. Un rol al que se le quitaron todos los permisos queda vacío.
        if (empty($perms) && ! $this->rolePermissionsSeeded()) {
            $map = config('permissions.roles', []);
            $perms = is_array($map[$role] ?? null) ? $map[$role] : [];
        }

        $set = array_fill_keys(array_values(array_unique(array_map('strval', $perms))), true);
        try {
            $overrides = \Illuminate\Support\Facades\DB::table('user_permission_overrides')->where('user_id', $this->id)->get(['permission', 'allowed']);
            foreach ($overrides as $ov) {
                $perm = (string) $ov->permission;
                if ($ov->allowed) $set[$perm] = true;
                else unset($set[$perm]);
            }
        } catch (\Throwable $e) {
            // ignore overrides if table unavailable
        }

        $resolved = array_keys($set);
        $this->resolvedPermissions = $resolved;
        return $resolved;
    }

    private function rolePermissionsSeeded(): bool
    {
        try {
            return \Illuminate\Support\Facades\DB::table('role_permissions')->exists();
        } catch (\Throwable $e) {
            return false;
        }
    }

    public function hasPermission(string $permission): bool
    {
        $perms = $this->permissions();
        return in_array('*', $perms, true) || in_array($permission, $perms, true);
    }

    public function toPublicArray(): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'phone' => $this->phone,
            'role' => $this->role,
            'barber_id' => $this->barber_id,
            'points' => $this->pointsBalance(),
            'email_verified' => $this->hasVerifiedEmail(),
            'comeback_reminders' => (bool) ($this->comeback_reminders ?? true),
            'barber_alerts' => (bool) ($this->barber_alerts ?? true),
            'marketing_opt_out' => (bool) ($this->marketing_opt_out ?? false),
            'birthday' => $this->birthday?->format('Y-m-d'),
            'permissions' => $this->permissions(),
        ];
    }
}
