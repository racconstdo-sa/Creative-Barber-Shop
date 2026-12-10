<?php

namespace App\Http\Controllers;

use App\Models\Setting;
use Illuminate\Http\Response;

/**
 * Manifest de la app instalable, sitemap y robots.txt generados desde la
 * configuración (Admin > Marca y contacto), en vez de archivos fijos. En
 * producción Nginx manda estas tres rutas acá; en desarrollo Vite sirve los
 * archivos de frontend/public como respaldo.
 */
class SiteMetaController extends Controller
{
    private const PAGES = ['/', '/servicios', '/galeria', '/equipo', '/reservar', '/tienda', '/contacto', '/aviso-legal', '/privacidad', '/terminos-puntos'];

    private function siteUrl(): string
    {
        return rtrim((string) config('app.frontend_url'), '/');
    }

    public function manifest(): Response
    {
        $site = Setting::site();
        $name = trim((string) ($site['name'] ?? '')) ?: (string) config('app.name');
        $short = trim((string) ($site['short_name'] ?? '')) ?: $name;
        $color = (string) ($site['palette']['ink'] ?? '#0C0C0D');
        if (! preg_match('/^#[0-9A-Fa-f]{6}$/', $color)) {
            $color = '#0C0C0D';
        }

        $manifest = [
            'name' => $name,
            // Android corta el nombre bajo el ícono a unos 12 caracteres.
            'short_name' => rtrim(mb_strimwidth($short, 0, 12, '')),
            'description' => 'Reservá tu turno, mostrá tu QR de check-in y seguí tus puntos.',
            'lang' => 'es-GT',
            'id' => '/',
            'start_url' => '/?source=pwa',
            'scope' => '/',
            'display' => 'standalone',
            'orientation' => 'portrait',
            'background_color' => $color,
            'theme_color' => $color,
            'icons' => [
                ['src' => '/icons/icon-192.png', 'sizes' => '192x192', 'type' => 'image/png', 'purpose' => 'any'],
                ['src' => '/icons/icon-512.png', 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'any'],
                ['src' => '/icons/icon-maskable-512.png', 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'maskable'],
            ],
            'shortcuts' => [
                ['name' => 'Mi QR y turnos', 'short_name' => 'Mi QR', 'url' => '/cuenta?tab=qr&source=pwa', 'icons' => [['src' => '/icons/icon-192.png', 'sizes' => '192x192']]],
                ['name' => 'Reservar turno', 'short_name' => 'Reservar', 'url' => '/reservar?source=pwa', 'icons' => [['src' => '/icons/icon-192.png', 'sizes' => '192x192']]],
            ],
        ];

        return response(json_encode($manifest, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT), 200, [
            'Content-Type' => 'application/manifest+json; charset=utf-8',
            'Cache-Control' => 'no-cache',
        ]);
    }

    public function sitemap(): Response
    {
        $base = e($this->siteUrl());
        $urls = implode("\n", array_map(fn ($path) => "  <url><loc>{$base}{$path}</loc></url>", self::PAGES));
        $xml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n{$urls}\n</urlset>\n";

        return response($xml, 200, ['Content-Type' => 'application/xml; charset=utf-8', 'Cache-Control' => 'public, max-age=3600']);
    }

    /**
     * Vista previa para robots de redes sociales (WhatsApp, Facebook, X, Telegram…):
     * HTML mínimo con Open Graph por página. Nginx manda acá solo a esos robots.
     */
    public function preview(string $path = ''): Response
    {
        $site = Setting::site();
        $home = $site['home'] ?? [];
        $pages = $site['pages']['heroes'] ?? [];
        $name = trim((string) ($site['name'] ?? '')) ?: (string) config('app.name');
        $base = $this->siteUrl();
        $path = '/'.ltrim($path, '/');
        // {dato} o, en textos viejos, {{dato}}.
        $values = [
            'name' => $name,
            'short_name' => (string) ($site['short_name'] ?? $name),
            'city' => (string) ($site['city'] ?? ''),
            'address' => (string) ($site['address'] ?? ''),
            'price_from' => (string) ($site['price_from'] ?? ''),
        ];
        $tokens = fn (string $t) => preg_replace_callback('/\{\{\s*(\w+)\s*\}\}|\{(\w+)\}/',
            fn ($m) => $values[($m[1] ?? '') !== '' ? $m[1] : ($m[2] ?? '')] ?? $m[0], $t) ?? $t;

        $map = [
            '/servicios' => 'services', '/equipo' => 'team', '/tienda' => 'shop',
            '/galeria' => 'gallery', '/contacto' => 'contact', '/carrito' => 'cart',
        ];
        $first = '/'.explode('/', trim($path, '/'))[0];

        $title = $name.(filled($site['tagline'] ?? null) ? ' · '.$site['tagline'] : '');
        $description = (string) ($site['description'] ?? '');
        $image = (string) ($home['hero_image'] ?? '');
        $private = in_array($first, ['/turno', '/resena', '/cuenta', '/panel', '/admin', '/restablecer'], true);

        if (isset($map[$first]) && isset($pages[$map[$first]])) {
            $hero = $pages[$map[$first]];
            $heading = trim(($hero['title'] ?? '').' '.($hero['script'] ?? ''));
            $title = ($heading !== '' ? $tokens($heading).' · ' : '').$name;
            $description = $tokens((string) ($hero['description'] ?? '')) ?: $description;
            $image = (string) ($hero['image'] ?? '') ?: $image;
        } elseif ($first === '/reservar') {
            $title = 'Reservá tu turno · '.$name;
            $description = 'Elegí servicio, barbero y horario en línea'.(filled($site['price_from'] ?? null) ? '. Cortes desde '.$site['price_from'].'.' : '.');
        } elseif ($private) {
            $description = 'Reservá tu turno en línea.';
        }

        if ($image !== '' && str_starts_with($image, '/')) {
            $image = $base.$image;
        }
        $url = $base.($private ? '/' : $path);
        $e = fn (string $v) => htmlspecialchars($v, ENT_QUOTES | ENT_HTML5, 'UTF-8');

        $html = '<!doctype html><html lang="es"><head><meta charset="utf-8">'
            .'<title>'.$e($title).'</title>'
            .'<meta name="description" content="'.$e($description).'">'
            .($private ? '<meta name="robots" content="noindex">' : '<link rel="canonical" href="'.$e($url).'">')
            .'<meta property="og:type" content="website">'
            .'<meta property="og:site_name" content="'.$e($name).'">'
            .'<meta property="og:title" content="'.$e($title).'">'
            .'<meta property="og:description" content="'.$e($description).'">'
            .'<meta property="og:url" content="'.$e($url).'">'
            .($image !== '' ? '<meta property="og:image" content="'.$e($image).'"><meta name="twitter:image" content="'.$e($image).'">' : '')
            .'<meta property="og:locale" content="es_GT">'
            .'<meta name="twitter:card" content="'.($image !== '' ? 'summary_large_image' : 'summary').'">'
            .'<meta name="twitter:title" content="'.$e($title).'">'
            .'<meta name="twitter:description" content="'.$e($description).'">'
            .'</head><body><h1>'.$e($title).'</h1><p>'.$e($description).'</p><a href="'.$e($url).'">'.$e($url).'</a></body></html>';

        return response($html, 200, ['Content-Type' => 'text/html; charset=utf-8', 'Cache-Control' => 'public, max-age=600']);
    }

    public function robots(): Response
    {
        $body = "User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /panel\nDisallow: /cuenta\nDisallow: /resena/\nDisallow: /turno/\nDisallow: /api/\n\nSitemap: {$this->siteUrl()}/sitemap.xml\n";

        return response($body, 200, ['Content-Type' => 'text/plain; charset=utf-8', 'Cache-Control' => 'public, max-age=3600']);
    }
}
