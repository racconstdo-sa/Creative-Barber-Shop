<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class CashClosing extends Model
{
    protected $fillable = [
        'date', 'barber_id', 'expected_cash_cents', 'counted_cash_cents', 'difference_cents', 'totals', 'notes', 'user_id',
    ];

    protected function casts(): array
    {
        return [
            'date' => 'date',
            'totals' => 'array',
            'expected_cash_cents' => 'integer',
            'counted_cash_cents' => 'integer',
            'difference_cents' => 'integer',
        ];
    }

    public function barber()
    {
        return $this->belongsTo(Barber::class);
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function toAdminArray(): array
    {
        return [
            'id' => $this->id,
            'date' => $this->date?->toDateString(),
            'barber_id' => $this->barber_id,
            'barber_name' => $this->barber?->name,
            'expected_cash_cents' => $this->expected_cash_cents,
            'counted_cash_cents' => $this->counted_cash_cents,
            'difference_cents' => $this->difference_cents,
            'totals' => $this->totals,
            'notes' => $this->notes,
            'closed_by' => $this->user?->name,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
