<?php

use App\Http\Controllers\SiteMetaController;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return response()->json([
        'name' => config('app.name'),
        'status' => 'ok',
        'docs' => '/api',
    ]);
});

// Generados desde la configuración del sitio (ver SiteMetaController).
Route::get('/manifest.webmanifest', [SiteMetaController::class, 'manifest']);
Route::get('/sitemap.xml', [SiteMetaController::class, 'sitemap']);
Route::get('/robots.txt', [SiteMetaController::class, 'robots']);
// Vista previa para robots de redes sociales (Nginx los manda acá; ver nginx.prod.conf).
Route::get('/_preview/{path?}', [SiteMetaController::class, 'preview'])->where('path', '.*');
