<?php

namespace App\Http\Controllers;

use App\Rules\GuatemalaPhone;
use App\Models\Appointment;
use App\Models\Barber;
use App\Models\Service;
use App\Models\WaitlistEntry;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class WaitlistController extends Controller
{
    public function store(Request $request)
    {
        $data = $request->validate([
            'service_id' => ['required', 'integer', 'exists:services,id'],
            'barber_id' => ['nullable', 'integer', 'exists:barbers,id'],
            'date' => ['required', 'date_format:Y-m-d', 'after_or_equal:today', 'before_or_equal:+60 days'],
            'time_from' => ['nullable', 'date_format:H:i'],
            'time_to' => ['nullable', 'date_format:H:i', 'after:time_from'],
            'customer_name' => ['required', 'string', 'max:120'],
            'customer_phone' => ['required', 'string', 'max:30', new GuatemalaPhone],
            'customer_email' => ['nullable', 'email', 'max:190'],
        ]);

        Service::where('is_active', true)->findOrFail($data['service_id']);
        if (! empty($data['barber_id'])) {
            Barber::where('is_active', true)->findOrFail($data['barber_id']);
        }

        $phoneKey = Appointment::phoneKey($data['customer_phone']);
        $duplicate = WaitlistEntry::where('status', WaitlistEntry::STATUS_WAITING)
            ->whereDate('date', $data['date'])
            ->where('service_id', $data['service_id'])
            ->where('phone_key', $phoneKey)
            ->exists();
        if ($duplicate) {
            throw ValidationException::withMessages(['date' => 'Ya estás en la lista de espera para ese día. Te avisamos si se libera un lugar.']);
        }

        $entry = WaitlistEntry::create($data + [
            'user_id' => auth('sanctum')->id(),
            'status' => WaitlistEntry::STATUS_WAITING,
        ]);

        return response()->json([
            'message' => 'Listo, quedaste en la lista de espera. Si se libera un lugar te avisamos por WhatsApp o correo.',
            'entry' => ['id' => $entry->id, 'date' => $entry->date->toDateString(), 'status' => $entry->status],
        ], 201);
    }
}
