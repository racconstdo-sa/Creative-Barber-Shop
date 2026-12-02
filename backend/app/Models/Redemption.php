<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class Redemption extends Model
{
    protected $fillable = [
        'code',
        'user_id',
        'reward_id',
        'points_spent',
        'status',
        'expires_at',
        'used_at',
        'used_by',
        'barber_id',
    ];

    protected function casts(): array
    {
        return [
            'expires_at' => 'datetime',
            'used_at' => 'datetime',
            'points_spent' => 'integer',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (self $redemption) {
            if (blank($redemption->code)) {
                do {
                    $code = Setting::codePrefix().'-R-'.strtoupper(Str::random(5));
                } while (self::where('code', $code)->exists());

                $redemption->code = $code;
            }
        });
    }

    public function reward()
    {
        return $this->belongsTo(Reward::class);
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    /** Usuario que escaneó el canje. */
    public function usedBy()
    {
        return $this->belongsTo(User::class, 'used_by');
    }

    /** Barbero que entregó el premio. */
    public function barber()
    {
        return $this->belongsTo(Barber::class);
    }

    /** Fila para el panel del barbero, Admin › Premios y Caja. */
    public function toStaffArray(): array
    {
        return [
            'id' => $this->id,
            'code' => $this->code,
            'status' => $this->status,
            'points_spent' => (int) $this->points_spent,
            'created_at' => $this->created_at?->toIso8601String(),
            'expires_at' => $this->expires_at?->toDateString(),
            'used_at' => $this->used_at?->toIso8601String(),
            'reward_name' => $this->reward?->name,
            'customer_name' => $this->user?->name,
            'customer_phone' => $this->user?->phone,
            'barber_name' => $this->barber?->name,
            'used_by_name' => $this->usedBy?->name,
        ];
    }

    public function toPublicArray(): array
    {
        return [
            'code' => $this->code,
            'status' => $this->status,
            'points_spent' => $this->points_spent,
            'expires_at' => $this->expires_at?->toDateString(),
            'used_at' => $this->used_at?->toDateString(),
            'reward' => $this->reward?->only(['id', 'name', 'description']),
        ];
    }
}
