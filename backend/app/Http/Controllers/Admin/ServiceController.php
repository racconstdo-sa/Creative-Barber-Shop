<?php

namespace App\Http\Controllers\Admin;

use App\Models\Service;
use Illuminate\Http\Request;

class ServiceController extends AdminController
{
    public function index()
    {
        $services = Service::with('category')->orderBy('sort')->orderBy('name')->get();

        return response()->json(['data' => $services->map->toAdminArray()->values()]);
    }

    public function store(Request $request)
    {
        $data = $this->validated($request);
        $data['slug'] = $this->uniqueSlug(Service::class, $data['name']);
        $data['sort'] = $data['sort'] ?? (int) Service::max('sort') + 1;
        $data['is_featured'] = $request->boolean('is_featured', true);
        $data['is_active'] = $request->boolean('is_active', true);

        $service = Service::create($data)->load('category');
        $this->audit($request, 'service.created', 'service', $service->id, $service->name, null, $service->toAdminArray());

        return response()->json([
            'message' => 'Servicio creado.',
            'data' => $service->toAdminArray(),
        ], 201);
    }

    public function update(Request $request, Service $service)
    {
        $data = $this->validated($request);
        $data['is_featured'] = $request->has('is_featured') ? $request->boolean('is_featured') : $service->is_featured;
        $data['is_active'] = $request->has('is_active') ? $request->boolean('is_active') : $service->is_active;

        $before = $service->toAdminArray();
        $service->update($data);
        $service->refresh()->load('category');
        $this->audit($request, 'service.updated', 'service', $service->id, $service->name, $before, $service->toAdminArray());

        return response()->json([
            'message' => 'Servicio actualizado.',
            'data' => $service->toAdminArray(),
        ]);
    }

    public function destroy(Request $request, Service $service)
    {
        // Borrar un servicio borra en cascada sus citas (y con ellas el historial
        // y los puntos). Si tiene alguna, pasada o futura, se oculta en su lugar.
        if ($service->appointments()->exists()) {
            $before = $service->toAdminArray();
            $service->update(['is_active' => false]);
            $this->audit($request, 'service.archived', 'service', $service->id, $service->name, $before, $service->fresh()->toAdminArray());

            return $this->archived('El servicio tiene citas registradas: quedó oculto del sitio en vez de borrarse, para no perder el historial.');
        }

        $before = $service->toAdminArray();
        $service->delete();
        $this->audit($request, 'service.deleted', 'service', $before['id'], $before['name'], $before, null);

        return response()->json(['message' => 'Servicio eliminado.']);
    }

    private function validated(Request $request): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'description' => ['nullable', 'string', 'max:600'],
            'duration_min' => ['required', 'integer', 'min:5', 'max:300'],
            'price_cents' => ['required', 'integer', 'min:0', 'max:5000000'],
            'service_category_id' => ['nullable', 'integer', 'exists:service_categories,id'],
            'is_featured' => ['sometimes', 'boolean'],
            'is_active' => ['sometimes', 'boolean'],
            'sort' => ['nullable', 'integer', 'min:0', 'max:9999'],
        ]);
    }
}
