<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ServiceCategory extends Model
{
    protected $fillable = [
        'slug',
        'name',
        'description',
        'sort',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
            'sort' => 'integer',
        ];
    }

    public function services()
    {
        return $this->hasMany(Service::class);
    }

    public function toPublicArray(): array
    {
        return [
            'id' => $this->id,
            'slug' => $this->slug,
            'name' => $this->name,
            'description' => $this->description,
            'sort' => $this->sort,
        ];
    }

    public function toAdminArray(): array
    {
        return $this->toPublicArray() + [
            'is_active' => $this->is_active,
            'services_count' => (int) ($this->services_count ?? $this->services()->count()),
        ];
    }
}
