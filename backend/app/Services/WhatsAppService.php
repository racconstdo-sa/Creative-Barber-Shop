<?php

namespace App\Services;

use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Habla con el servicio interno de WhatsApp (carpeta whatsapp/, whatsapp-web.js).
 *
 * El número se vincula escaneando un QR desde Admin › Notificaciones. El servicio no
 * manda al instante: encola los mensajes y los suelta de a uno con una pausa al azar
 * y un tope por hora, y avisa a /api/whatsapp/events cuando cada uno sale o falla.
 *
 * Sin WHATSAPP_SERVICE_URL o WHATSAPP_TOKEN, isConfigured() es false y los avisos
 * quedan registrados con un enlace wa.me para mandarlos a mano.
 */
class WhatsAppService
{
    public function isConfigured(): bool
    {
        return filled(config('services.whatsapp.service_url')) && filled(config('services.whatsapp.token'));
    }

    /** Número en formato internacional sin "+" (ej. 50255551234). Null si no es válido. */
    public static function normalize(?string $phone): ?string
    {
        $digits = preg_replace('/\D+/', '', (string) $phone);
        if ($digits === '') {
            return null;
        }
        $digits = ltrim($digits, '0');
        $country = preg_replace('/\D+/', '', (string) config('services.whatsapp.default_country', '502'));
        if (strlen($digits) === 8 && $country !== '') {
            $digits = $country.$digits;
        }

        return strlen($digits) >= 10 && strlen($digits) <= 15 ? $digits : null;
    }

    /**
     * Estado del servicio para el panel. Nunca lanza: si no responde lo dice en status.
     *
     * @return array{configured: bool, status: string, qr: ?string, me: ?array, queue: ?array, error?: string}
     */
    public function status(): array
    {
        $base = ['configured' => $this->isConfigured(), 'status' => 'not_configured', 'qr' => null, 'me' => null, 'queue' => null];
        if (! $base['configured']) {
            return $base;
        }

        try {
            $response = $this->client(5)->get('/status');
            if (! $response->successful()) {
                return ['status' => 'unreachable', 'error' => "El servicio respondió {$response->status()}."] + $base;
            }

            return array_merge($base, [
                'status' => (string) $response->json('status', 'starting'),
                'qr' => $response->json('qr'),
                'me' => $response->json('me'),
                'queue' => $response->json('queue'),
            ]);
        } catch (\Throwable $e) {
            return ['status' => 'unreachable', 'error' => 'No se pudo hablar con el servicio de WhatsApp.'] + $base;
        }
    }

    /**
     * Deja el mensaje en la cola del servicio.
     *
     * @return array{provider: string, position: ?int}
     *
     * @throws WhatsAppDisconnected si el número no está vinculado
     * @throws RuntimeException      si el teléfono no sirve o el servicio falla
     */
    public function send(string $phone, string $body, ?string $ref = null, ?string $imagePath = null): array
    {
        if (! $this->isConfigured()) {
            throw new RuntimeException('WhatsApp no está configurado.');
        }
        $to = self::normalize($phone);
        if (! $to) {
            throw new RuntimeException("Teléfono inválido para WhatsApp: {$phone}");
        }

        try {
            $payload = ['to' => $to, 'message' => $body, 'ref' => $ref];
            if ($image = self::image($imagePath)) {
                $payload['image'] = $image; // el texto va como pie de la foto
            }
            $response = $this->client(15)->post('/send', $payload);
        } catch (\Illuminate\Http\Client\ConnectionException $e) {
            throw new WhatsAppDisconnected('No se pudo hablar con el servicio de WhatsApp.');
        }

        if ($response->status() === 409) {
            throw new WhatsAppDisconnected((string) $response->json('message', 'WhatsApp no está vinculado.'));
        }
        if (! $response->successful()) {
            throw new RuntimeException("El servicio de WhatsApp respondió {$response->status()}: ".mb_strimwidth((string) ($response->json('message') ?? $response->body()), 0, 300, '…'));
        }

        return ['provider' => 'whatsapp-web', 'position' => $response->json('position')];
    }

    /**
     * Foto lista para el servicio (base64). Null si no hay ruta, no existe o no es una imagen
     * aceptable: en ese caso el mensaje sale igual, solo con texto.
     *
     * @return array{mimetype: string, data: string, filename: string}|null
     */
    public static function image(?string $path): ?array
    {
        if (! $path || ! is_file($path) || ! is_readable($path) || filesize($path) > 4 * 1024 * 1024) {
            return null;
        }
        $mime = mime_content_type($path) ?: '';
        if (! in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true)) {
            return null;
        }

        return ['mimetype' => $mime, 'data' => base64_encode((string) file_get_contents($path)), 'filename' => basename($path)];
    }

    public function logout(): void
    {
        $this->client(20)->post('/logout')->throw();
    }

    public static function validToken(?string $token): bool
    {
        $expected = (string) config('services.whatsapp.token');

        return $expected !== '' && is_string($token) && hash_equals($expected, $token);
    }

    private function client(int $timeout): PendingRequest
    {
        return Http::baseUrl(rtrim((string) config('services.whatsapp.service_url'), '/'))
            ->timeout($timeout)
            ->acceptJson()
            ->withHeaders(['X-Whatsapp-Token' => (string) config('services.whatsapp.token')]);
    }
}
