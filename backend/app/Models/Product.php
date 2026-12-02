<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Product extends Model
{
    protected $fillable = [
        'slug',
        'sku',
        'name',
        'description',
        'price_cents',
        'cost_cents',
        'image_url',
        'category',
        'supplier',
        'stock',
        'reorder_point',
        'is_active',
        'archived_at',
        'sort',
    ];

    protected function casts(): array
    {
        return [
            'price_cents' => 'integer',
            'cost_cents' => 'integer',
            'stock' => 'integer',
            'reorder_point' => 'integer',
            'is_active' => 'boolean',
            'archived_at' => 'datetime',
        ];
    }

    /** Productos que el público puede ver en la tienda (incluye los agotados). */
    public function scopeVisible($query)
    {
        return $query->where('is_active', true)->whereNull('archived_at');
    }

    /**
     * Estado de disponibilidad para el admin:
     * archived = retirado del catálogo, hidden = oculto al público,
     * sold_out = publicado pero sin stock, available = publicado y a la venta.
     */
    public function availability(): string
    {
        if ($this->archived_at) {
            return 'archived';
        }
        if (! $this->is_active) {
            return 'hidden';
        }

        return (int) $this->stock > 0 ? 'available' : 'sold_out';
    }

    /** Alerta de precio: el costo (última compra) iguala o supera el precio de venta. */
    public function hasPriceAlert(): bool
    {
        return ! $this->archived_at && (int) $this->cost_cents > 0 && (int) $this->cost_cents >= (int) $this->price_cents;
    }

    public function scopeWithPriceAlert($query)
    {
        return $query->whereNull('archived_at')->where('cost_cents', '>', 0)->whereColumn('cost_cents', '>=', 'price_cents');
    }

    public function toPublicArray(): array
    {
        return [
            'id' => $this->id,
            'slug' => $this->slug,
            'name' => $this->name,
            'description' => $this->description,
            'price_cents' => $this->price_cents,
            'image_url' => $this->image_url,
            'category' => $this->category,
            'stock' => $this->stock,
        ];
    }

    public function toAdminArray(): array
    {
        return $this->toPublicArray() + [
            'sku' => $this->sku,
            'supplier' => $this->supplier,
            'cost_cents' => $this->cost_cents,
            'reorder_point' => $this->reorder_point,
            'is_active' => $this->is_active,
            'archived_at' => $this->archived_at?->toIso8601String(),
            'availability' => $this->availability(),
            'sort' => $this->sort,
            'margin_cents' => max(0, (int) $this->price_cents - (int) $this->cost_cents),
            'inventory_value_cents' => max(0, (int) $this->stock) * max(0, (int) $this->cost_cents),
            'low_stock' => (int) $this->stock <= (int) $this->reorder_point,
            'price_alert' => $this->hasPriceAlert(),
        ];
    }
}
