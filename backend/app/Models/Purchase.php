<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Purchase extends Model
{
    protected $fillable = [
        'document_number', 'supplier', 'purchased_at', 'document_path', 'document_name',
        'total_cost_cents', 'note', 'user_id',
    ];

    protected function casts(): array
    {
        return [
            'purchased_at' => 'date',
            'total_cost_cents' => 'integer',
        ];
    }

    public function items(): HasMany { return $this->hasMany(PurchaseItem::class); }
    public function user(): BelongsTo { return $this->belongsTo(User::class); }

    public function toAdminArray(): array
    {
        return [
            'id' => $this->id,
            'document_number' => $this->document_number,
            'supplier' => $this->supplier,
            'purchased_at' => $this->purchased_at?->toDateString(),
            'has_document' => (bool) $this->document_path,
            'document_name' => $this->document_name,
            'total_cost_cents' => $this->total_cost_cents,
            'note' => $this->note,
            'user' => $this->user ? ['id' => $this->user->id, 'name' => $this->user->name] : null,
            'items' => $this->items->map(fn (PurchaseItem $item) => [
                'id' => $item->id,
                'product_id' => $item->product_id,
                'product_name' => $item->product?->name,
                'quantity' => $item->quantity,
                'unit_cost_cents' => $item->unit_cost_cents,
                'line_total_cents' => $item->line_total_cents,
            ])->values(),
            'units' => (int) $this->items->sum('quantity'),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
