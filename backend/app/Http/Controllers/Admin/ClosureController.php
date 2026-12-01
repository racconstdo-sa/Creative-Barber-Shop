<?php

namespace App\Http\Controllers\Admin;

use App\Models\Appointment;
use App\Models\Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

class ClosureController extends AdminController
{
    public function index()
    {
        $closures = Closure::whereDate('date', '>=', Carbon::today()->subDays(30)->toDateString())->orderBy('date')->get();

        return response()->json(['data' => $closures->map->toAdminArray()->values()]);
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'date' => ['required', 'date_format:Y-m-d'],
            'reason' => ['nullable', 'string', 'max:160'],
        ]);
        if (Closure::whereDate('date', $data['date'])->exists()) {
            throw \Illuminate\Validation\ValidationException::withMessages(['date' => 'Ese día ya está marcado como cerrado.']);
        }

        $closure = Closure::create($data);
        $this->audit($request, 'closure.created', 'closure', $closure->id, $closure->date->toDateString(), null, $closure->toAdminArray());

        // Los turnos ya reservados ese día no se cancelan solos: se avisa para gestionarlos.
        $booked = Appointment::booked()->whereDate('date', $closure->date->toDateString())->count();

        return response()->json([
            'message' => $booked
                ? "Día cerrado. Ojo: hay {$booked} turno(s) reservados ese día; reprogramalos o cancelalos desde Citas."
                : 'Día cerrado: no se ofrecen turnos.',
            'data' => $closure->toAdminArray(),
            'booked_appointments' => $booked,
        ], 201);
    }

    public function destroy(Request $request, Closure $closure)
    {
        $before = $closure->toAdminArray();
        $closure->delete();
        $this->audit($request, 'closure.deleted', 'closure', $before['id'], $before['date'], $before, null);

        return response()->json(['message' => 'El local vuelve a abrir ese día.']);
    }
}
