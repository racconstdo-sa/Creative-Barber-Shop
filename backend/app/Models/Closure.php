<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Día en que cierra todo el local (feriado, capacitación…): no se ofrecen turnos. */
class Closure extends Model
{
    protected $fillable = ['date', 'reason'];

    protected function casts(): array
    {
        return ['date' => 'date'];
    }

    public static function isClosed(string $date): bool
    {
        return static::whereDate('date', $date)->exists();
    }

    public function toAdminArray(): array
    {
        return ['id' => $this->id, 'date' => $this->date?->toDateString(), 'reason' => $this->reason];
    }
}
