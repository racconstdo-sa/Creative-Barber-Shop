<?php

namespace App\Http\Controllers\Admin;

use App\Models\Barber;
use App\Models\BarberBlock;
use Illuminate\Http\Request;

class BarberBlockController extends AdminController
{
    public function index(Request $request)
    {
        $data = $request->validate([
            'barber_id' => ['nullable', 'integer', 'exists:barbers,id'],
            'date' => ['nullable', 'date_format:Y-m-d'],
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:date_from'],
        ]);

        $query = BarberBlock::query()->with('barber:id,name')->orderBy('date')->orderBy('start_time');

        if (! empty($data['barber_id'])) {
            $query->where('barber_id', $data['barber_id']);
        }
        if (! empty($data['date'])) {
            $query->whereDate('date', $data['date']);
        }
        if (! empty($data['date_from'])) {
            $query->whereDate('date', '>=', $data['date_from']);
        }
        if (! empty($data['date_to'])) {
            $query->whereDate('date', '<=', $data['date_to']);
        }

        $blocks = $query->limit(200)->get()->map(fn (BarberBlock $block) => $block->toAdminArray() + [
            'barber_name' => $block->barber?->name,
        ])->values();

        return response()->json(['data' => $blocks]);
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'barber_id' => ['required', 'integer', 'exists:barbers,id'],
            'date' => ['required', 'date_format:Y-m-d'],
            'start_time' => ['nullable', 'date_format:H:i'],
            'end_time' => ['nullable', 'date_format:H:i'],
            'reason' => ['nullable', 'string', 'max:160'],
        ]);

        $start = $data['start_time'] ?? null;
        $end = $data['end_time'] ?? null;
        if (($start === null) xor ($end === null)) {
            return response()->json(['message' => 'Indicá hora de inicio y fin, o dejá ambas vacías para bloquear el día completo.'], 422);
        }
        if ($start !== null && $end !== null && $end <= $start) {
            return response()->json(['message' => 'La hora de fin debe ser posterior a la hora de inicio.'], 422);
        }

        $barber = Barber::findOrFail($data['barber_id']);
        $block = BarberBlock::create([
            'barber_id' => $barber->id,
            'date' => $data['date'],
            'start_time' => $start ? $start . ':00' : null,
            'end_time' => $end ? $end . ':00' : null,
            'reason' => $data['reason'] ?? null,
        ]);

        $payload = $block->toAdminArray() + ['barber_name' => $barber->name];
        $this->audit($request, 'barber_block.created', 'barber_block', $block->id, $barber->name . ' ' . $block->date->format('Y-m-d'), null, $payload);

        return response()->json(['message' => 'Bloqueo agregado.', 'data' => $payload], 201);
    }

    public function destroy(Request $request, BarberBlock $block)
    {
        $block->loadMissing('barber:id,name');
        $before = $block->toAdminArray() + ['barber_name' => $block->barber?->name];
        $block->delete();
        $this->audit($request, 'barber_block.deleted', 'barber_block', $before['id'], ($before['barber_name'] ?? 'Barbero') . ' ' . ($before['date'] ?? ''), $before, null);

        return response()->json(['message' => 'Bloqueo eliminado.']);
    }
}
