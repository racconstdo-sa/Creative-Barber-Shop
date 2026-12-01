<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Review extends Model
{
    /** Días que dura el enlace para dejar la reseña. */
    const LINK_DAYS = 14;

    protected $fillable = [
        'appointment_id', 'user_id', 'barber_id', 'service_id', 'token', 'customer_name',
        'rating', 'comment', 'is_published', 'requested_at', 'submitted_at',
    ];

    protected function casts(): array
    {
        return [
            'rating' => 'integer',
            'is_published' => 'boolean',
            'requested_at' => 'datetime',
            'submitted_at' => 'datetime',
        ];
    }

    public function appointment()
    {
        return $this->belongsTo(Appointment::class);
    }

    public function barber()
    {
        return $this->belongsTo(Barber::class);
    }

    public function service()
    {
        return $this->belongsTo(Service::class);
    }

    /** "Marta López" → "Marta L." para mostrar en el sitio. */
    public function publicName(): string
    {
        $parts = preg_split('/\s+/', trim($this->customer_name)) ?: [];
        $first = $parts[0] ?? 'Cliente';
        $last = isset($parts[1]) ? mb_strtoupper(mb_substr($parts[1], 0, 1)).'.' : '';

        return trim($first.' '.$last);
    }

    public function isOpen(): bool
    {
        return $this->submitted_at === null
            && $this->requested_at !== null
            && $this->requested_at->gt(now()->subDays(self::LINK_DAYS));
    }

    public function toPublicArray(): array
    {
        return [
            'id' => $this->id,
            'name' => $this->publicName(),
            'rating' => $this->rating,
            'comment' => $this->comment,
            'barber' => $this->barber ? ['name' => $this->barber->name, 'slug' => $this->barber->slug] : null,
            'service' => $this->service?->name,
            'date' => $this->submitted_at?->toDateString(),
        ];
    }

    public function toAdminArray(): array
    {
        return $this->toPublicArray() + [
            'customer_name' => $this->customer_name,
            'is_published' => $this->is_published,
            'appointment_code' => $this->appointment?->code,
            'submitted_at' => $this->submitted_at?->toIso8601String(),
        ];
    }
}
