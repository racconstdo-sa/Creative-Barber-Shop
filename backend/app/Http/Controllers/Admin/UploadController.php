<?php

namespace App\Http\Controllers\Admin;

use App\Services\ImageOptimizer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

/**
 * POST /api/admin/uploads — fotos del panel (productos, equipo, galería, portadas).
 *
 * Se guardan optimizadas (ver ImageOptimizer): achicadas, sin metadatos y una sola vez por
 * contenido. purpose=share es para lo que se ve fuera del sitio (portada de WhatsApp, foto
 * de la vista previa de enlaces) y sale en JPEG, que lo muestran todas las apps.
 */
class UploadController extends AdminController
{
    public function store(Request $request, ImageOptimizer $optimizer)
    {
        $maxKb = max(512, (int) config('uploads.max_kb', 8192));
        $request->validate([
            'image' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:'.$maxKb],
            'purpose' => ['nullable', 'string', 'in:general,share'],
        ], [
            'image.max' => 'La imagen no puede pesar más de '.round($maxKb / 1024).' MB.',
            'image.mimes' => 'Subí una imagen JPG, PNG o WebP.',
        ]);

        $format = $request->input('purpose') === 'share' ? ImageOptimizer::FORMAT_JPEG : ImageOptimizer::FORMAT_WEBP;
        $stored = $optimizer->store($request->file('image'), 'uploads', 'public', $format);

        return response()->json([
            'url' => url(Storage::disk('public')->url($stored['path'])),
            'bytes' => $stored['bytes'],
            'original_bytes' => $stored['original_bytes'],
        ]);
    }
}
