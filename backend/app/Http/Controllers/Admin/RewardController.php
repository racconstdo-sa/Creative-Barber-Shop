<?php

namespace App\Http\Controllers\Admin;

use App\Models\Reward;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class RewardController extends AdminController
{
    private function rules(?int $id = null): array
    {
        return [
            'name' => ['required', 'string', 'max:120'],
            'slug' => ['nullable', 'string', 'max:120', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/', Rule::unique('rewards', 'slug')->ignore($id)],
            'description' => ['nullable', 'string', 'max:300'],
            'points_cost' => ['required', 'integer', 'min:1', 'max:100000'],
            'stock' => ['nullable', 'integer', 'min:0', 'max:100000'],
            'is_active' => ['sometimes', 'boolean'],
            'sort' => ['nullable', 'integer', 'min:0', 'max:999'],
        ];
    }

    public function index()
    {
        $rewards = Reward::orderBy('sort')->orderBy('id')->get();

        return response()->json(['data' => $rewards->map->toAdminArray()->values()]);
    }

    public function store(Request $request)
    {
        $data = $request->validate($this->rules());
        $data['slug'] = $data['slug'] ?? $this->uniqueSlug(Reward::class, $data['name']);
        $data['is_active'] = $data['is_active'] ?? true;
        $data['sort'] = $data['sort'] ?? 0;

        $reward = Reward::create($data);
        $this->audit($request, 'reward.created', 'reward', $reward->id, $reward->name, null, $reward->toAdminArray());

        return response()->json([
            'message' => 'Premio creado.',
            'data' => $reward->toAdminArray(),
        ], 201);
    }

    public function update(Request $request, Reward $reward)
    {
        $data = $request->validate($this->rules($reward->id));

        if (empty($data['slug'])) {
            unset($data['slug']);
        }

        $data['is_active'] = $data['is_active'] ?? $reward->is_active;
        $data['sort'] = $data['sort'] ?? $reward->sort;

        $before = $reward->toAdminArray();
        $reward->update($data);
        $reward->refresh();
        $this->audit($request, 'reward.updated', 'reward', $reward->id, $reward->name, $before, $reward->toAdminArray());

        return response()->json([
            'message' => 'Premio actualizado.',
            'data' => $reward->toAdminArray(),
        ]);
    }

    public function destroy(Request $request, Reward $reward)
    {
        $before = $reward->toAdminArray();
        $reward->update(['is_active' => false]);
        $this->audit($request, 'reward.archived', 'reward', $reward->id, $reward->name, $before, $reward->fresh()->toAdminArray());

        return $this->archived('Premio archivado. Ya no aparece para los clientes.');
    }
}
