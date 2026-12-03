<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Servicio agregado a un turno en la barbería (ver AppointmentAdjustService). */
class AppointmentExtra extends Model
{
    protected $fillable = ['appointment_id', 'service_id', 'name', 'price_cents', 'duration_min', 'added_by'];

    protected function casts(): array
    {
        return [
            'price_cents' => 'integer',
            'duration_min' => 'integer',
        ];
    }

    public function appointment()
    {
        return $this->belongsTo(Appointment::class);
    }

    public function toPublicArray(): array
    {
        return [
            'id' => $this->id,
            'service_id' => $this->service_id,
            'name' => $this->name,
            'price_cents' => $this->price_cents,
            'duration_min' => $this->duration_min,
        ];
    }
}
