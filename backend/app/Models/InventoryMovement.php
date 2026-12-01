<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class InventoryMovement extends Model
{
    protected $fillable = [
        'product_id', 'user_id', 'quantity', 'unit_cost_cents', 'stock_before', 'stock_after',
        'type', 'reason', 'reference_type', 'reference_id', 'note', 'meta',
    ];

    protected function casts(): array
    {
        return ['meta' => 'array'];
    }

    public function product(): BelongsTo { return $this->belongsTo(Product::class); }
    public function user(): BelongsTo { return $this->belongsTo(User::class); }

    public function toAdminArray(): array
    {
        return [
            'id' => $this->id,
            'product_id' => $this->product_id,
            'product_name' => $this->product?->name,
            'user' => $this->user ? ['id' => $this->user->id, 'name' => $this->user->name] : null,
            'quantity' => $this->quantity,
            'unit_cost_cents' => $this->unit_cost_cents,
            'stock_before' => $this->stock_before,
            'stock_after' => $this->stock_after,
            'type' => $this->type,
            'reason' => $this->reason,
            'reference_type' => $this->reference_type,
            'reference_id' => $this->reference_id,
            'note' => $this->note,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
