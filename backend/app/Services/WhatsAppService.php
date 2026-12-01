<?php

namespace App\Services;

use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Envío de WhatsApp por el proveedor configurado (WHATSAPP_PROVIDER):
 *
 * - meta     WhatsApp Cloud API oficial. Para escribirle a alguien que no te habló en
 *            las últimas 24 h, WhatsApp exige una plantilla aprobada: si hay
 *            WHATSAPP_TEMPLATE se usa (el texto va como parámetro {{1}}); si no, se
 *            manda texto libre, que solo llega dentro de esa ventana de 24 h.
 * - twilio   API de Twilio (texto; en producción Twilio también exige plantillas).
 * - webhook  POST JSON a WHATSAPP_WEBHOOK_URL (n8n, Make, un bot propio…).
 *
 * Sin proveedor, isConfigured() es false y los avisos quedan registrados con un
 * enlace wa.me para mandarlos a mano.
 */
class WhatsAppService
{
    public function provider(): string
    {
        $provider = strtolower(trim((string) config('services.whatsapp.provider')));
        if ($provider === '' && filled(config('services.whatsapp.webhook_url'))) {
            return 'webhook'; // compatibilidad: antes solo existía el webhook
        }

        return $provider;
    }

    public function isConfigured(): bool
    {
        return match ($this->provider()) {
            'meta' => filled(config('services.whatsapp.token')) && filled(config('services.whatsapp.phone_number_id')),
            'twilio' => filled(config('services.whatsapp.twilio_sid')) && filled(config('services.whatsapp.twilio_token')) && filled(config('services.whatsapp.twilio_from')),
            'webhook' => filled(config('services.whatsapp.webhook_url')),
            default => false,
        };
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
     * Manda el mensaje y devuelve datos del proveedor para el registro.
     *
     * @return array{provider: string, http_status: int, message_id: ?string}
     */
    public function send(string $phone, string $body, array $meta = []): array
    {
        $to = self::normalize($phone);
        if (! $to) {
            throw new RuntimeException("Teléfono inválido para WhatsApp: {$phone}");
        }

        $provider = $this->provider();
        $response = match ($provider) {
            'meta' => $this->sendMeta($to, $body),
            'twilio' => $this->sendTwilio($to, $body),
            'webhook' => $this->sendWebhook($to, $body, $meta),
            default => throw new RuntimeException('WhatsApp no está configurado.'),
        };

        if (! $response->successful()) {
            $error = $response->json('error.message') ?? $response->json('message') ?? $response->body();
            throw new RuntimeException("{$provider} respondió {$response->status()}: ".mb_strimwidth((string) $error, 0, 300, '…'));
        }

        return [
            'provider' => $provider,
            'http_status' => $response->status(),
            'message_id' => $response->json('messages.0.id') ?? $response->json('sid'),
        ];
    }

    private function sendMeta(string $to, string $body): Response
    {
        $version = (string) config('services.whatsapp.graph_version', 'v21.0');
        $url = "https://graph.facebook.com/{$version}/".config('services.whatsapp.phone_number_id').'/messages';
        $template = trim((string) config('services.whatsapp.template'));

        $payload = $template !== ''
            ? [
                'messaging_product' => 'whatsapp',
                'to' => $to,
                'type' => 'template',
                'template' => [
                    'name' => $template,
                    'language' => ['code' => (string) config('services.whatsapp.template_lang', 'es')],
                    'components' => [[
                        'type' => 'body',
                        // Las plantillas no aceptan saltos de línea en los parámetros.
                        'parameters' => [['type' => 'text', 'text' => mb_strimwidth(preg_replace('/\s+/', ' ', $body), 0, 1000, '…')]],
                    ]],
                ],
            ]
            : [
                'messaging_product' => 'whatsapp',
                'to' => $to,
                'type' => 'text',
                'text' => ['preview_url' => true, 'body' => $body],
            ];

        return Http::timeout(15)->acceptJson()->withToken((string) config('services.whatsapp.token'))->post($url, $payload);
    }

    private function sendTwilio(string $to, string $body): Response
    {
        $sid = (string) config('services.whatsapp.twilio_sid');
        $from = preg_replace('/^whatsapp:/', '', (string) config('services.whatsapp.twilio_from'));

        return Http::timeout(15)->asForm()->withBasicAuth($sid, (string) config('services.whatsapp.twilio_token'))
            ->post("https://api.twilio.com/2010-04-01/Accounts/{$sid}/Messages.json", [
                'From' => 'whatsapp:'.(str_starts_with($from, '+') ? $from : '+'.$from),
                'To' => 'whatsapp:+'.$to,
                'Body' => $body,
            ]);
    }

    private function sendWebhook(string $to, string $body, array $meta): Response
    {
        $request = Http::timeout(10)->acceptJson();
        if (filled(config('services.whatsapp.token'))) {
            $request = $request->withToken((string) config('services.whatsapp.token'));
        }

        return $request->post((string) config('services.whatsapp.webhook_url'), ['to' => $to, 'body' => $body] + $meta);
    }
}
