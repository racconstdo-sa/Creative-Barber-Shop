<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class CustomerPackage extends Model
{
    protected $fillable = [
        'user_id', 'package_id', 'name', 'service_id', 'sessions_total', 'sessions_used',
        'price_paid_cents', 'payment_method', 'expires_at', 'sold_by',
    ];

    protected function casts(): array
    {
        return ['expires_at' => 'datetime', 'sessions_total' => 'integer', 'sessions_used' => 'integer', 'price_paid_cents' => 'integer'];
    }

    protected static function booted(): void
    {
        static::creating(function (self $package) {
            if (blank($package->code)) {
                do {
                    $code = Setting::codePrefix().'-B-'.strtoupper(Str::random(5));
                } while (self::where('code', $code)->exists());
                $package->code = $code;
            }
        });
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function service()
    {
        return $this->belongsTo(Service::class);
    }

    public function remaining(): int
    {
        return max(0, $this->sessions_total - $this->sessions_used);
    }

    public function isUsable(?int $serviceId = null): bool
    {
        return $this->remaining() > 0
            && ($this->expires_at === null || $this->expires_at->isFuture())
            && ($this->service_id === null || $serviceId === null || $this->service_id === $serviceId);
    }

    /** Valor de una sesión: lo que pagó dividido las sesiones (base de la comisión). */
    public function sessionValueCents(): int
    {
        return $this->sessions_total > 0 ? intdiv($this->price_paid_cents, $this->sessions_total) : 0;
    }

    public function toPublicArray(): array
    {
        return [
            'id' => $this->id,
            'code' => $this->code,
            'name' => $this->name,
            'service_name' => $this->service?->name,
            'sessions_total' => $this->sessions_total,
            'sessions_used' => $this->sessions_used,
            'remaining' => $this->remaining(),
            'expires_at' => $this->expires_at?->toDateString(),
            'usable' => $this->isUsable(),
        ];
    }
}
