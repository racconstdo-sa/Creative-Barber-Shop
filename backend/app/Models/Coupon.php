<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

class Coupon extends Model
{
    protected $fillable = [
        'code','name','type','value','min_total_cents','max_uses','used_count','starts_at','ends_at','is_active'
    ];

    protected function casts(): array
    {
        return [
            'value' => 'integer',
            'min_total_cents' => 'integer',
            'max_uses' => 'integer',
            'used_count' => 'integer',
            'is_active' => 'boolean',
            'starts_at' => 'datetime',
            'ends_at' => 'datetime',
        ];
    }

    public function isCurrentlyValidFor(int $subtotalCents): array
    {
        if (!$this->is_active) return [false, 'Este cupón no está activo.'];
        $now = now();
        if ($this->starts_at && $now->lt($this->starts_at)) return [false, 'Este cupón todavía no está vigente.'];
        if ($this->ends_at && $now->gt($this->ends_at)) return [false, 'Este cupón ya venció.'];
        if ($this->max_uses !== null && $this->used_count >= $this->max_uses) return [false, 'Este cupón ya alcanzó su límite de usos.'];
        if ($subtotalCents < $this->min_total_cents) return [false, 'El pedido no alcanza el mínimo para este cupón.'];
        return [true, null];
    }

    public function discountFor(int $subtotalCents): int
    {
        if ($this->type === 'percent') {
            $discount = (int) floor($subtotalCents * ($this->value / 100));
        } else {
            $discount = (int) $this->value;
        }
        return max(0, min($discount, $subtotalCents));
    }

    public function toAdminArray(): array
    {
        return [
            'id' => $this->id,
            'code' => $this->code,
            'name' => $this->name,
            'type' => $this->type,
            'value' => $this->value,
            'min_total_cents' => $this->min_total_cents,
            'max_uses' => $this->max_uses,
            'used_count' => $this->used_count,
            'starts_at' => $this->starts_at?->toIso8601String(),
            'ends_at' => $this->ends_at?->toIso8601String(),
            'is_active' => $this->is_active,
        ];
    }
}
