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
