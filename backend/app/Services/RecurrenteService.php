<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Pagos en línea con Recurrente (https://docs.recurrente.com):
 * - POST /api/checkouts (header X-SECRET-KEY) crea el checkout y devuelve checkout_url.
 * - GET /api/checkouts/{id} confirma el estado (unpaid | paid | payment_in_progress | expired).
 * - Webhooks firmados con Svix (svix-id, svix-timestamp, svix-signature; secreto whsec_…).
 */
class RecurrenteService
{
    private const BASE = 'https://app.recurrente.com/api';

    public function isConfigured(): bool
    {
        return filled(config('services.recurrente.secret_key'));
    }

    /** @return array{id: string, checkout_url: string} */
    public function createCheckout(string $name, int $amountCents, string $successUrl, string $cancelUrl, array $metadata, string $idempotencyKey): array
    {
        if ($amountCents < 500) {
            throw new RuntimeException('Recurrente cobra como mínimo Q5.');
        }

        $response = Http::timeout(15)->acceptJson()
            ->withHeaders(['X-SECRET-KEY' => (string) config('services.recurrente.secret_key'), 'Idempotency-Key' => $idempotencyKey])
            ->post(self::BASE.'/checkouts', [
                'items' => [[
                    'name' => mb_strimwidth($name, 0, 120, '…'),
                    'amount_in_cents' => $amountCents,
                    'currency' => 'GTQ',
                    'quantity' => 1,
                ]],
                'success_url' => $successUrl,
                'cancel_url' => $cancelUrl,
                'metadata' => array_map(fn ($v) => is_bool($v) || is_float($v) ? $v : (string) $v, $metadata),
            ]);

        if (! $response->successful() || ! $response->json('checkout_url')) {
            throw new RuntimeException('Recurrente respondió '.$response->status().': '.mb_strimwidth($response->body(), 0, 300, '…'));
        }

        return ['id' => (string) $response->json('id'), 'checkout_url' => (string) $response->json('checkout_url')];
    }

    /** Estado del checkout consultado al servidor de Recurrente (nunca confiar en el regreso del navegador). */
    public function checkoutStatus(string $checkoutId): ?string
    {
        $response = Http::timeout(10)->acceptJson()
            ->withHeaders(['X-SECRET-KEY' => (string) config('services.recurrente.secret_key')])
            ->get(self::BASE.'/checkouts/'.rawurlencode($checkoutId));

        return $response->successful() ? $response->json('status') : null;
    }

    /**
     * Verifica la firma Svix del webhook: HMAC-SHA256 (clave = base64 de lo que sigue a
     * "whsec_") sobre "{svix-id}.{svix-timestamp}.{cuerpo}", comparado con cada "v1,<firma>".
     */
    public function verifyWebhook(string $payload, ?string $id, ?string $timestamp, ?string $signatures): bool
    {
        $secret = (string) config('services.recurrente.webhook_secret');
        if ($secret === '' || ! $id || ! $timestamp || ! $signatures) {
            return false;
        }
        if (! ctype_digit($timestamp) || abs(time() - (int) $timestamp) > 300) {
            return false; // fuera de la ventana de 5 minutos: posible reenvío
        }

        $key = base64_decode(str_starts_with($secret, 'whsec_') ? substr($secret, 6) : $secret, true);
        if ($key === false) {
            return false;
        }
        $expected = base64_encode(hash_hmac('sha256', "{$id}.{$timestamp}.{$payload}", $key, true));

        foreach (preg_split('/\s+/', trim($signatures)) as $candidate) {
            [$version, $signature] = array_pad(explode(',', $candidate, 2), 2, '');
            if ($version === 'v1' && hash_equals($expected, $signature)) {
                return true;
            }
        }

        return false;
    }
}
