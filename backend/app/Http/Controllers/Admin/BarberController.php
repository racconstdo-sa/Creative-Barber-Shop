<?php

namespace App\Http\Controllers\Admin;

use App\Models\Barber;
use Illuminate\Http\Request;

class BarberController extends AdminController
{
    public function index()
    {
        $barbers = Barber::orderBy('sort')->orderBy('name')->get();

        return response()->json(['data' => $barbers->map->toAdminArray()->values()]);
    }

    public function store(Request $request)
    {
        $data = $this->validated($request);
        $data['slug'] = $this->uniqueSlug(Barber::class, $data['name']);
        $data['sort'] = $data['sort'] ?? (int) Barber::max('sort') + 1;
        $data['work_days'] = $this->workDays($data['work_days'] ?? []);
        $data['is_active'] = $request->boolean('is_active', true);

        $barber = Barber::create($data);
        $this->audit($request, 'barber.created', 'barber', $barber->id, $barber->name, null, $barber->toAdminArray());

        return response()->json([
            'message' => 'Barbero agregado al equipo.',
            'data' => $barber->toAdminArray(),
        ], 201);
    }

    public function update(Request $request, Barber $barber)
    {
        $data = $this->validated($request);
        $data['work_days'] = $this->workDays($data['work_days'] ?? $barber->work_days ?? []);
        $data['is_active'] = $request->has('is_active') ? $request->boolean('is_active') : $barber->is_active;

        $before = $barber->toAdminArray();
        $barber->update($data);
        $barber->refresh();
        $this->audit($request, 'barber.updated', 'barber', $barber->id, $barber->name, $before, $barber->toAdminArray());

        return response()->json([
            'message' => 'Barbero actualizado.',
            'data' => $barber->toAdminArray(),
        ]);
    }

    public function destroy(Request $request, Barber $barber)
    {
        // Borrar un barbero borra en cascada sus citas (historial, caja y puntos).
        // Si tiene alguna, pasada o futura, se oculta en su lugar.
        if ($barber->appointments()->exists()) {
            $before = $barber->toAdminArray();
            $barber->update(['is_active' => false]);
            $this->audit($request, 'barber.archived', 'barber', $barber->id, $barber->name, $before, $barber->fresh()->toAdminArray());

            return $this->archived('El barbero tiene citas registradas: quedó oculto del sitio en vez de borrarse, para no perder el historial.');
        }

        $before = $barber->toAdminArray();
        $barber->delete();
        $this->audit($request, 'barber.deleted', 'barber', $before['id'], $before['name'], $before, null);

        return response()->json(['message' => 'Barbero eliminado.']);
    }

    private function validated(Request $request): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'title' => ['required', 'string', 'max:100'],
            'bio' => ['nullable', 'string', 'max:800'],
            'photo_url' => ['nullable', 'string', 'max:500'],
            'instagram' => ['nullable', 'string', 'max:80'],
            'work_days' => ['required_without:schedule', 'array', 'min:1'],
            'work_days.*' => ['integer', 'between:0,6'],
            'start_time' => ['required_without:schedule', 'date_format:H:i'],
            'end_time' => ['required_without:schedule', 'date_format:H:i', 'after:start_time'],
            'commission_percent' => ['sometimes', 'integer', 'min:0', 'max:100'],
            // Horario por día (opcional). Claves 0..6 (0 = domingo); null = no trabaja.
            'schedule' => ['sometimes', 'nullable', 'array'],
            'schedule.*' => ['nullable', 'array'],
            'schedule.*.start' => ['required_with:schedule.*', 'date_format:H:i'],
            'schedule.*.end' => ['required_with:schedule.*', 'date_format:H:i'],
            'schedule.*.breaks' => ['sometimes', 'array', 'max:4'],
            'schedule.*.breaks.*.start' => ['required', 'date_format:H:i'],
            'schedule.*.breaks.*.end' => ['required', 'date_format:H:i'],
            'is_active' => ['sometimes', 'boolean'],
            'sort' => ['nullable', 'integer', 'min:0', 'max:9999'],
        ]);

        if (array_key_exists('schedule', $data)) {
            $data['schedule'] = $this->normalizeSchedule($data['schedule']);
            if ($data['schedule'] !== null) {
                // Se mantiene el horario simple coherente (resumen en el sitio y compatibilidad).
                $days = array_keys(array_filter($data['schedule']));
                if (! $days) {
                    throw \Illuminate\Validation\ValidationException::withMessages(['schedule' => 'Elegí al menos un día de trabajo.']);
                }
                $data['work_days'] = array_map('intval', $days);
                $data['start_time'] = min(array_column(array_filter($data['schedule']), 'start'));
                $data['end_time'] = max(array_column(array_filter($data['schedule']), 'end'));
            }
        }

        return $data;
    }

    /** Valida horas (fin > inicio, descansos dentro del horario) y deja claves "0".."6". */
    private function normalizeSchedule(?array $schedule): ?array
    {
        if ($schedule === null) {
            return null;
        }
        $out = [];
        for ($d = 0; $d <= 6; $d++) {
            $day = $schedule[$d] ?? $schedule[(string) $d] ?? null;
            if (! is_array($day)) {
                $out[(string) $d] = null;
                continue;
            }
            if ($day['end'] <= $day['start']) {
                throw \Illuminate\Validation\ValidationException::withMessages(["schedule.{$d}" => 'La hora de salida tiene que ser después de la de entrada.']);
            }
            $breaks = [];
            foreach ($day['breaks'] ?? [] as $b) {
                if ($b['end'] <= $b['start'] || $b['start'] < $day['start'] || $b['end'] > $day['end']) {
                    throw \Illuminate\Validation\ValidationException::withMessages(["schedule.{$d}" => 'Cada descanso tiene que estar dentro del horario del día.']);
                }
                $breaks[] = ['start' => $b['start'], 'end' => $b['end']];
            }
            $out[(string) $d] = ['start' => $day['start'], 'end' => $day['end'], 'breaks' => $breaks];
        }

        return $out;
    }

    private function workDays(array $days): array
    {
        return collect($days)
            ->map(fn ($day) => (int) $day)
            ->unique()
            ->sort()
            ->values()
            ->all();
    }
}
