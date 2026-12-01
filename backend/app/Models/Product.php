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
        ];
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
            'sort' => $this->sort,
            'margin_cents' => max(0, (int) $this->price_cents - (int) $this->cost_cents),
            'inventory_value_cents' => max(0, (int) $this->stock) * max(0, (int) $this->cost_cents),
            'low_stock' => (int) $this->stock <= (int) $this->reorder_point,
        ];
    }
}
