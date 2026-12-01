<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Barber extends Model
{
    protected $fillable = [
        'slug',
        'name',
        'title',
        'bio',
        'photo_url',
        'instagram',
        'work_days',
        'start_time',
        'end_time',
        'commission_percent',
        'schedule',
        'is_active',
        'sort',
    ];

    protected function casts(): array
    {
        return [
            'work_days' => 'array',
            'schedule' => 'array',
            'is_active' => 'boolean',
        ];
    }

    public function appointments()
    {
        return $this->hasMany(Appointment::class);
    }

    public function blocks()
    {
        return $this->hasMany(BarberBlock::class);
    }

    /**
     * Horario de un día de la semana (0 = domingo): ['start' => 'H:i', 'end' => 'H:i',
     * 'breaks' => [['start','end'], …]] o null si no trabaja. Usa el horario por día
     * si está cargado; si no, el horario simple (mismos horarios todos los días).
     */
    public function hoursFor(int $dayOfWeek): ?array
    {
        if (is_array($this->schedule)) {
            $day = $this->schedule[(string) $dayOfWeek] ?? $this->schedule[$dayOfWeek] ?? null;
            if (! is_array($day) || empty($day['start']) || empty($day['end'])) {
                return null;
            }

            return [
                'start' => substr((string) $day['start'], 0, 5),
                'end' => substr((string) $day['end'], 0, 5),
                'breaks' => array_values(array_filter(
                    array_map(fn ($b) => is_array($b) && ! empty($b['start']) && ! empty($b['end'])
                        ? ['start' => substr((string) $b['start'], 0, 5), 'end' => substr((string) $b['end'], 0, 5)]
                        : null, (array) ($day['breaks'] ?? [])),
                )),
            ];
        }

        if (! in_array($dayOfWeek, $this->work_days ?? [], true)) {
            return null;
        }

        return [
            'start' => substr((string) $this->start_time, 0, 5),
            'end' => substr((string) $this->end_time, 0, 5),
            'breaks' => [],
        ];
    }

    public function worksOn(int $dayOfWeek): bool
    {
        return $this->hoursFor($dayOfWeek) !== null;
    }

    public function toPublicArray(): array
    {
        return [
            'id' => $this->id,
            'slug' => $this->slug,
            'name' => $this->name,
            'title' => $this->title,
            'bio' => $this->bio,
            'photo_url' => $this->photo_url,
            'instagram' => $this->instagram,
        ];
    }

    public function toAdminArray(): array
    {
        return $this->toPublicArray() + [
            'work_days' => $this->work_days ?? [],
            'start_time' => substr((string) $this->start_time, 0, 5),
            'end_time' => substr((string) $this->end_time, 0, 5),
            'commission_percent' => (int) ($this->commission_percent ?? 0),
            'schedule' => $this->schedule,
            'is_active' => $this->is_active,
            'sort' => $this->sort,
        ];
    }
}
