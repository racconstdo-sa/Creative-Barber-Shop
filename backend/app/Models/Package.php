<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Package extends Model
{
    protected $fillable = ['name', 'description', 'service_id', 'sessions', 'price_cents', 'validity_days', 'is_active'];

    protected function casts(): array
    {
        return ['is_active' => 'boolean', 'sessions' => 'integer', 'price_cents' => 'integer', 'validity_days' => 'integer'];
    }

    public function service()
    {
        return $this->belongsTo(Service::class);
    }

    public function toArrayForAdmin(): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'description' => $this->description,
            'service_id' => $this->service_id,
            'service_name' => $this->service?->name,
            'sessions' => $this->sessions,
            'price_cents' => $this->price_cents,
            'validity_days' => $this->validity_days,
            'is_active' => $this->is_active,
        ];
    }
}
