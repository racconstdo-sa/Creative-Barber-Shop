<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Reward extends Model
{
    protected $fillable = [
        'slug',
        'name',
        'description',
        'points_cost',
        'stock',
        'is_active',
        'sort',
    ];

    protected function casts(): array
    {
        return [
            'points_cost' => 'integer',
            'stock' => 'integer',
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
            'points_cost' => $this->points_cost,
            'stock' => $this->stock,
        ];
    }

    public function toAdminArray(): array
    {
        return array_merge($this->toPublicArray(), [
            'is_active' => (bool) $this->is_active,
            'sort' => (int) $this->sort,
        ]);
    }
}
