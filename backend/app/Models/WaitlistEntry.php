<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class WaitlistEntry extends Model
{
    const STATUS_WAITING = 'waiting';
    const STATUS_NOTIFIED = 'notified';
    const STATUS_EXPIRED = 'expired';
    const STATUS_CANCELLED = 'cancelled';

    protected $fillable = [
        'user_id', 'service_id', 'barber_id', 'date', 'time_from', 'time_to',
        'customer_name', 'customer_phone', 'customer_email', 'status', 'notified_at',
    ];

    protected function casts(): array
    {
        return [
            'date' => 'date',
            'notified_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::saving(function (self $entry) {
            $entry->phone_key = Appointment::phoneKey($entry->customer_phone);
        });
    }

    public function service()
    {
        return $this->belongsTo(Service::class);
    }

    public function barber()
    {
        return $this->belongsTo(Barber::class);
    }

    public function toAdminArray(): array
    {
        return [
            'id' => $this->id,
            'date' => $this->date?->toDateString(),
            'time_from' => $this->time_from ? substr((string) $this->time_from, 0, 5) : null,
            'time_to' => $this->time_to ? substr((string) $this->time_to, 0, 5) : null,
            'customer_name' => $this->customer_name,
            'customer_phone' => $this->customer_phone,
            'customer_email' => $this->customer_email,
            'status' => $this->status,
            'notified_at' => $this->notified_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
            'service' => $this->service ? ['id' => $this->service->id, 'name' => $this->service->name] : null,
            'barber' => $this->barber ? ['id' => $this->barber->id, 'name' => $this->barber->name] : null,
        ];
    }
}
