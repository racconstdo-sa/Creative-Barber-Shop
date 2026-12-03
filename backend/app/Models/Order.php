<?php

namespace App\Models;

use App\Support\Phone;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class Order extends Model
{
    const STATUS_PENDING = 'pending';
    const STATUS_READY = 'ready';
    const STATUS_DELIVERED = 'delivered';
    const STATUS_CANCELLED = 'cancelled';

    protected $fillable = [
        'code',
        'user_id',
        'coupon_id',
        'coupon_code',
        'customer_name',
        'customer_phone',
        'customer_email',
        'notes',
        'subtotal_cents',
        'discount_cents',
        'total_cents',
        'payment_method',
        'payment_reference',
        'paid_at',
        'status',
    ];

    /** Siempre "+502 XXXX XXXX" al guardar. */
    protected function customerPhone(): Attribute
    {
        return Attribute::make(set: fn (?string $value) => Phone::format($value));
    }

    protected function casts(): array
    {
        return [
            'total_cents' => 'integer',
            'subtotal_cents' => 'integer',
            'discount_cents' => 'integer',
            'paid_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (self $order) {
            if (blank($order->code)) {
                do {
                    $code = Setting::codePrefix().'-P-'.strtoupper(Str::random(5));
                } while (self::where('code', $code)->exists());

                $order->code = $code;
            }
        });
    }

    public function items()
    {
        return $this->hasMany(OrderItem::class);
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    /**
     * Datos visibles con sólo el código (comprobante público). Sin PII.
     */
    public function toPublicArray(): array
    {
        return [
            'code' => $this->code,
            'status' => $this->status,
            'subtotal_cents' => $this->subtotal_cents ?: $this->total_cents,
            'discount_cents' => $this->discount_cents ?? 0,
            'coupon_code' => $this->coupon_code,
            'total_cents' => $this->total_cents,
            'created_at' => $this->created_at?->toIso8601String(),
            'items' => $this->items->map(fn (OrderItem $item) => [
                'name' => $item->name,
                'quantity' => $item->quantity,
                'unit_price_cents' => $item->unit_price_cents,
                'line_total_cents' => $item->line_total_cents,
            ])->all(),
        ];
    }

    /**
     * Datos completos para el panel de administración.
     */
    public function toAdminArray(): array
    {
        return array_merge($this->toPublicArray(), [
            'id' => $this->id,
            'user_id' => $this->user_id,
            'customer_name' => $this->customer_name,
            'customer_phone' => $this->customer_phone,
            'customer_email' => $this->customer_email,
            'notes' => $this->notes,
            'payment_method' => $this->payment_method,
            'payment_reference' => $this->payment_reference,
            'paid_at' => $this->paid_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ]);
    }
}
