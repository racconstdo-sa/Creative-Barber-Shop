<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Service extends Model
{
    protected $fillable = [
        'slug',
        'name',
        'description',
        'duration_min',
        'price_cents',
        'service_category_id',
        'is_featured',
        'is_active',
        'sort',
    ];

    protected function casts(): array
    {
        return [
            'is_featured' => 'boolean',
            'is_active' => 'boolean',
            'duration_min' => 'integer',
            'price_cents' => 'integer',
        ];
    }

    public function category()
    {
        return $this->belongsTo(ServiceCategory::class, 'service_category_id');
    }

    public function appointments()
    {
        return $this->hasMany(Appointment::class);
    }

    public function toPublicArray(): array
    {
        return [
            'id' => $this->id,
            'slug' => $this->slug,
            'name' => $this->name,
            'description' => $this->description,
            'duration_min' => $this->duration_min,
            'price_cents' => $this->price_cents,
            'category_id' => $this->service_category_id,
            'category' => $this->category ? [
                'id' => $this->category->id,
                'slug' => $this->category->slug,
                'name' => $this->category->name,
            ] : null,
            'is_featured' => $this->is_featured,
        ];
    }

    public function toAdminArray(): array
    {
        return $this->toPublicArray() + [
            'is_active' => $this->is_active,
            'sort' => $this->sort,
        ];
    }
}
