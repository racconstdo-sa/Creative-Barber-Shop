<?php

namespace App\Http\Controllers\Admin;

use App\Models\ServiceCategory;
use Illuminate\Http\Request;

class ServiceCategoryController extends AdminController
{
    public function index()
    {
        $categories = ServiceCategory::withCount('services')->orderBy('sort')->orderBy('name')->get();

        return response()->json(['data' => $categories->map->toAdminArray()->values()]);
    }

    public function store(Request $request)
    {
        $data = $this->validated($request);
        $data['slug'] = $this->uniqueSlug(ServiceCategory::class, $data['name']);
        $data['sort'] = $data['sort'] ?? (int) ServiceCategory::max('sort') + 1;
        $data['is_active'] = $request->boolean('is_active', true);

        $category = ServiceCategory::create($data);
        $this->audit($request, 'service_category.created', 'service_category', $category->id, $category->name, null, $category->toAdminArray());

        return response()->json(['message' => 'Categoría creada.', 'data' => $category->toAdminArray()], 201);
    }

    public function update(Request $request, ServiceCategory $category)
    {
        $data = $this->validated($request);
        $data['is_active'] = $request->has('is_active') ? $request->boolean('is_active') : $category->is_active;

        $before = $category->toAdminArray();
        $category->update($data);
        $this->audit($request, 'service_category.updated', 'service_category', $category->id, $category->name, $before, $category->toAdminArray());

        return response()->json(['message' => 'Categoría actualizada.', 'data' => $category->fresh()->toAdminArray()]);
    }

    public function destroy(Request $request, ServiceCategory $category)
    {
        $count = $category->services()->count();
        if ($count > 0) {
            return response()->json([
                'message' => "La categoría tiene {$count} servicio(s). Pasalos a otra categoría antes de borrarla, u ocultala.",
            ], 422);
        }

        $before = $category->toAdminArray();
        $category->delete();
        $this->audit($request, 'service_category.deleted', 'service_category', $before['id'], $before['name'], $before, null);

        return response()->json(['message' => 'Categoría eliminada.']);
    }

    private function validated(Request $request): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'description' => ['nullable', 'string', 'max:300'],
            'sort' => ['nullable', 'integer', 'min:0', 'max:9999'],
        ]);
    }
}
