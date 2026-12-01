<?php

namespace App\Http\Controllers\Admin;

use App\Models\GalleryItem;
use Illuminate\Http\Request;

class GalleryController extends AdminController
{
    public function index()
    {
        $items = GalleryItem::orderBy('sort')->orderBy('id')->get();

        return response()->json(['data' => $items->map->toAdminArray()->values()]);
    }

    public function store(Request $request)
    {
        $data = $this->validated($request);
        $data['sort'] = $data['sort'] ?? (int) GalleryItem::max('sort') + 1;
        $data['is_active'] = $request->boolean('is_active', true);

        $item = GalleryItem::create($data);
        $this->audit($request, 'gallery.created', 'gallery', $item->id, $item->caption ?? 'Foto', null, $item->toAdminArray());

        return response()->json([
            'message' => 'Foto agregada a la galería.',
            'data' => $item->toAdminArray(),
        ], 201);
    }

    public function update(Request $request, GalleryItem $gallery)
    {
        $data = $this->validated($request);
        $data['is_active'] = $request->has('is_active') ? $request->boolean('is_active') : $gallery->is_active;

        $before = $gallery->toAdminArray();
        $gallery->update($data);
        $gallery->refresh();
        $this->audit($request, 'gallery.updated', 'gallery', $gallery->id, $gallery->caption ?? 'Foto', $before, $gallery->toAdminArray());

        return response()->json([
            'message' => 'Foto actualizada.',
            'data' => $gallery->toAdminArray(),
        ]);
    }

    public function destroy(Request $request, GalleryItem $gallery)
    {
        $before = $gallery->toAdminArray();
        $gallery->delete();
        $this->audit($request, 'gallery.deleted', 'gallery', $before['id'], $before['caption'] ?? 'Foto', $before, null);

        return response()->json(['message' => 'Foto eliminada de la galería.']);
    }

    private function validated(Request $request): array
    {
        return $request->validate([
            'image_url' => ['required', 'string', 'max:500'],
            'caption' => ['nullable', 'string', 'max:120'],
            'tag' => ['nullable', 'string', 'max:40'],
            'sort' => ['nullable', 'integer', 'min:0', 'max:9999'],
            'is_active' => ['sometimes', 'boolean'],
        ]);
    }
}
