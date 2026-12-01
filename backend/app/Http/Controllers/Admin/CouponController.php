<?php

namespace App\Http\Controllers\Admin;

use App\Models\Coupon;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class CouponController extends AdminController
{
    public function index()
    {
        $coupons = Coupon::orderByDesc('id')->get();
        return response()->json(['data' => $coupons->map->toAdminArray()->values()]);
    }

    public function store(Request $request)
    {
        $data = $this->validated($request);
        $data['code'] = strtoupper(trim($data['code']));
        $data['is_active'] = $request->boolean('is_active', true);
        $coupon = Coupon::create($data);
        $this->audit($request, 'coupon.created', 'coupon', $coupon->id, $coupon->code, null, $coupon->toAdminArray());
        return response()->json(['message' => 'Cupón creado.', 'data' => $coupon->toAdminArray()], 201);
    }

    public function update(Request $request, Coupon $coupon)
    {
        $data = $this->validated($request, $coupon->id);
        $data['code'] = strtoupper(trim($data['code']));
        $data['is_active'] = $request->has('is_active') ? $request->boolean('is_active') : $coupon->is_active;
        $before = $coupon->toAdminArray();
        $coupon->update($data);
        $this->audit($request, 'coupon.updated', 'coupon', $coupon->id, $coupon->code, $before, $coupon->fresh()->toAdminArray());
        return response()->json(['message' => 'Cupón actualizado.', 'data' => $coupon->fresh()->toAdminArray()]);
    }

    public function destroy(Request $request, Coupon $coupon)
    {
        $before = $coupon->toAdminArray();
        $coupon->update(['is_active' => false]);
        $this->audit($request, 'coupon.archived', 'coupon', $coupon->id, $coupon->code, $before, $coupon->fresh()->toAdminArray());
        return response()->json(['message' => 'Cupón desactivado.']);
    }

    private function validated(Request $request, ?int $ignoreId = null): array
    {
        $data = $request->validate([
            'code' => ['required', 'string', 'max:40', Rule::unique('coupons', 'code')->ignore($ignoreId)],
            'name' => ['required', 'string', 'max:120'],
            'type' => ['required', Rule::in(['percent', 'fixed'])],
            'value' => ['required', 'integer', 'min:1'],
            'min_total_cents' => ['nullable', 'integer', 'min:0'],
            'max_uses' => ['nullable', 'integer', 'min:1'],
            'starts_at' => ['nullable', 'date'],
            'ends_at' => ['nullable', 'date', 'after_or_equal:starts_at'],
            'is_active' => ['sometimes', 'boolean'],
        ]);
        if (($data['type'] ?? null) === 'percent' && (int) $data['value'] > 100) {
            throw \Illuminate\Validation\ValidationException::withMessages(['value' => 'El porcentaje no puede ser mayor a 100.']);
        }
        return $data;
    }
}
