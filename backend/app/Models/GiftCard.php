<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class GiftCard extends Model
{
    protected $fillable = [
        'initial_cents', 'balance_cents', 'purchaser_name', 'recipient_name', 'message', 'payment_method', 'expires_at', 'sold_by',
    ];

    protected function casts(): array
    {
        return ['expires_at' => 'datetime', 'initial_cents' => 'integer', 'balance_cents' => 'integer'];
    }

    protected static function booted(): void
    {
        static::creating(function (self $card) {
            if (blank($card->code)) {
                do {
                    $code = Setting::codePrefix().'-G-'.strtoupper(Str::random(6));
                } while (self::where('code', $code)->exists());
                $card->code = $code;
            }
        });
    }

    public function isUsable(): bool
    {
        return $this->balance_cents > 0 && ($this->expires_at === null || $this->expires_at->isFuture());
    }

    public function toPublicArray(): array
    {
        return [
            'code' => $this->code,
            'balance_cents' => $this->balance_cents,
            'initial_cents' => $this->initial_cents,
            'recipient_name' => $this->recipient_name,
            'expires_at' => $this->expires_at?->toDateString(),
            'usable' => $this->isUsable(),
        ];
    }

    public function toAdminArray(): array
    {
        return $this->toPublicArray() + [
            'id' => $this->id,
            'purchaser_name' => $this->purchaser_name,
            'message' => $this->message,
            'payment_method' => $this->payment_method,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
