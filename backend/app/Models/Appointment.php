<?php

namespace App\Models;

use App\Support\Phone;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class Appointment extends Model
{
    const STATUS_PENDING = 'pending';
    const STATUS_CONFIRMED = 'confirmed';
    const STATUS_COMPLETED = 'completed';
    const STATUS_CANCELLED = 'cancelled';
    const STATUS_NO_SHOW = 'no_show';

    /** Medios de pago que entran a la caja (dinero que se recibe ese día). */
    const PAYMENT_METHODS = ['cash', 'card', 'transfer'];

    /** Medios que piden el N.º de comprobante (autorización de la tarjeta o de la transferencia). */
    const REFERENCE_METHODS = ['card', 'transfer'];

    /** Además: prepagos ya cobrados antes (paquete o tarjeta de regalo). */
    const PREPAID_METHODS = ['package', 'gift_card'];

    protected $fillable = [
        'code',
        'user_id',
        'service_id',
        'barber_id',
        'customer_name',
        'customer_phone',
        'customer_email',
        'date',
        'start_time',
        'end_time',
        'price_cents',
        'deposit_cents',
        'deposit_status',
        'deposit_checkout_id',
        'deposit_checkout_url',
        'deposit_paid_at',
        'payment_method',
        'payment_reference',
        'paid_cents',
        'tip_cents',
        'commission_percent',
        'paid_at',
        'paid_by',
        'customer_package_id',
        'gift_card_id',
        'status',
        'walk_in',
        'auto_closed',
        'checked_in_at',
        'points_awarded',
        'points_expected',
        'notes',
    ];

    /** Siempre "+502 XXXX XXXX" al guardar. */
    protected function customerPhone(): Attribute
    {
        return Attribute::make(set: fn (?string $value) => Phone::format($value));
    }

    protected function casts(): array
    {
        return [
            'date' => 'date',
            'checked_in_at' => 'datetime',
            'auto_closed' => 'boolean',
            'walk_in' => 'boolean',
            'price_cents' => 'integer',
            'paid_cents' => 'integer',
            'tip_cents' => 'integer',
            'commission_percent' => 'integer',
            'paid_at' => 'datetime',
            'deposit_cents' => 'integer',
            'deposit_paid_at' => 'datetime',
            'points_awarded' => 'integer',
            'points_expected' => 'integer',
        ];
    }

    /**
     * Teléfono normalizado para reconocer al mismo cliente aunque lo escriba
     * con espacios, guiones o con/sin +502: se usan los últimos 8 dígitos.
     */
    public static function phoneKey(?string $phone): ?string
    {
        $digits = preg_replace('/\D+/', '', (string) $phone);
        if ($digits === '') {
            return null;
        }

        return strlen($digits) > 8 ? substr($digits, -8) : $digits;
    }

    protected static function booted(): void
    {
        static::creating(function (self $appointment) {
            if (blank($appointment->code)) {
                do {
                    $code = Setting::codePrefix().'-'.strtoupper(Str::random(6));
                } while (self::where('code', $code)->exists());

                $appointment->code = $code;
            }
            if (blank($appointment->manage_token)) {
                $appointment->manage_token = Str::random(40);
            }
        });

        // Si un turno reservado se cancela o se mueve, el lugar original queda libre:
        // se avisa a la lista de espera de ese día (después de confirmar la transacción).
        // Aviso al barbero y al equipo de un turno nuevo (después de confirmar la transacción).
        static::created(function (self $appointment) {
            if (! in_array($appointment->status, [self::STATUS_PENDING, self::STATUS_CONFIRMED], true)) {
                return;
            }
            // Con seña pendiente se avisa recién cuando se paga (DepositService::markPaid).
            if ($appointment->deposit_status === 'pending') {
                return;
            }
            \Illuminate\Support\Facades\DB::afterCommit(function () use ($appointment) {
                try {
                    app(\App\Services\BarberAlertService::class)->created($appointment->loadMissing('service'));
                } catch (\Throwable $e) {
                    report($e);
                }
                try {
                    app(\App\Services\StaffAlertService::class)->appointmentCreated($appointment);
                } catch (\Throwable $e) {
                    report($e);
                }
            });
        });

        static::updated(function (self $appointment) {
            $wasBooked = in_array($appointment->getOriginal('status'), [self::STATUS_PENDING, self::STATUS_CONFIRMED], true);
            if (! $wasBooked) {
                return;
            }
            $cancelled = $appointment->wasChanged('status') && $appointment->status === self::STATUS_CANCELLED;
            $moved = ! $cancelled && $appointment->wasChanged(['date', 'start_time', 'barber_id']);
            if (! $cancelled && ! $moved) {
                return;
            }

            $barberId = (int) $appointment->getOriginal('barber_id');
            $date = \Illuminate\Support\Carbon::parse($appointment->getOriginal('date'))->toDateString();
            $time = (string) $appointment->getOriginal('start_time');
            \Illuminate\Support\Facades\DB::afterCommit(function () use ($appointment, $barberId, $date, $time, $cancelled) {
                try {
                    // Cancelar o mover libera el lugar original: se avisa a la lista de espera.
                    app(\App\Services\WaitlistService::class)->slotFreed($barberId, $date);
                } catch (\Throwable $e) {
                    report($e); // la lista de espera nunca debe romper una cancelación
                }
                try {
                    if ($appointment->deposit_status === 'expired') {
                        return; // nunca se le avisó: era un lugar apartado sin pagar
                    }
                    $alerts = app(\App\Services\BarberAlertService::class);
                    $appointment->loadMissing('service');
                    $cancelled ? $alerts->cancelled($appointment) : $alerts->moved($appointment, $barberId, $date, $time);
                    $staff = app(\App\Services\StaffAlertService::class);
                    $cancelled ? $staff->appointmentCancelled($appointment) : $staff->appointmentMoved($appointment, $date, $time);
                } catch (\Throwable $e) {
                    report($e);
                }
            });
        });

        static::saving(function (self $appointment) {
            if ($appointment->isDirty('customer_phone') || $appointment->phone_key === null) {
                $appointment->phone_key = self::phoneKey($appointment->customer_phone);
            }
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

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    /** Servicios agregados en la barbería. price_cents ya los incluye. */
    public function extras()
    {
        return $this->hasMany(AppointmentExtra::class)->orderBy('id');
    }

    public function review()
    {
        return $this->hasOne(Review::class);
    }

    public function loyaltyTransaction()
    {
        return $this->hasOne(LoyaltyTransaction::class);
    }

    public function scopeBooked($query)
    {
        return $query->whereIn('status', config('loyalty.blocking_statuses', [self::STATUS_PENDING, self::STATUS_CONFIRMED]));
    }

    /** Enlace privado para ver, cancelar o agendar el turno sin iniciar sesión. */
    public function manageUrl(): string
    {
        return rtrim((string) config('app.frontend_url'), '/').'/turno/'.$this->manage_token;
    }

    /**
     * Política única para cancelar y reprogramar (cuenta o enlace privado):
     * solo turnos reservados y hasta N horas antes.
     */
    public function assertModifiable(): void
    {
        if (! in_array($this->status, [self::STATUS_PENDING, self::STATUS_CONFIRMED], true)) {
            throw \Illuminate\Validation\ValidationException::withMessages([
                'appointment' => 'Ese turno ya no se puede modificar.',
            ]);
        }

        $hours = (int) config('booking.cancel_hours_before', 2);
        $startsAt = $this->date->copy()->setTimeFromTimeString((string) $this->start_time);

        if ($startsAt->lessThanOrEqualTo(now()->addHours($hours))) {
            throw \Illuminate\Validation\ValidationException::withMessages([
                'appointment' => "Solo podés cancelar o reprogramar hasta {$hours} horas antes del turno. Escribinos por WhatsApp.",
            ]);
        }
    }

    /**
     * Turno vigente para Mi cuenta (y su QR): de hoy en adelante. Los de hoy siguen vigentes
     * todo el día aunque ya haya pasado la hora: el barbero escanea el QR al terminar el corte
     * y el check-in se acepta durante todo el día del turno.
     */
    public function isUpcoming(): bool
    {
        return $this->date->isFuture() || $this->date->isToday();
    }

    public function toPublicArray(): array
    {
        return [
            'code' => $this->code,
            'status' => $this->status,
            'auto_closed' => (bool) $this->auto_closed,
            'walk_in' => (bool) $this->walk_in,
            'date' => $this->date?->toDateString(),
            'start_time' => substr((string) $this->start_time, 0, 5),
            'end_time' => substr((string) $this->end_time, 0, 5),
            'price_cents' => $this->price_cents,
            'deposit_cents' => (int) $this->deposit_cents,
            'deposit_status' => $this->deposit_status,
            'points_awarded' => (int) $this->points_awarded,
            'points_expected' => (int) $this->points_expected,
            'checked_in_at' => $this->checked_in_at?->toIso8601String(),
            'payment_method' => $this->payment_method,
            'payment_reference' => $this->payment_reference,
            'paid_cents' => $this->paid_cents,
            'tip_cents' => (int) $this->tip_cents,
            'paid_at' => $this->paid_at?->toIso8601String(),
            'customer_name' => $this->customer_name,
            'customer_phone' => $this->customer_phone,
            'notes' => $this->notes,
            'service' => $this->service?->toPublicArray(),
            'extras' => $this->extras->map(fn (AppointmentExtra $extra) => $extra->toPublicArray())->values()->all(),
            'barber' => $this->barber?->toPublicArray(),
        ];
    }
}
