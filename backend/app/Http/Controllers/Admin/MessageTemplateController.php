<?php

namespace App\Http\Controllers\Admin;

use App\Services\MessageTemplates;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/** Admin › Notificaciones › Mensajes: portada de WhatsApp y textos de los avisos a clientes. */
class MessageTemplateController extends AdminController
{
    public function show()
    {
        return response()->json(['data' => $this->payload()]);
    }

    public function update(Request $request)
    {
        $data = $request->validate([
            'cover_image' => ['present', 'nullable', 'string', 'max:500'],
            'templates' => ['required', 'array'],
            'templates.*' => ['array'],
            'templates.*.body' => ['nullable', 'string', 'max:'.MessageTemplates::MAX_LENGTH],
            'templates.*.cover' => ['boolean'],
        ], [
            'templates.*.body.max' => 'Cada mensaje puede tener hasta '.MessageTemplates::MAX_LENGTH.' caracteres.',
        ]);

        $cover = trim((string) ($data['cover_image'] ?? ''));
        if ($cover !== '' && ! MessageTemplates::uploadedFile($cover)) {
            throw ValidationException::withMessages(['cover_image' => 'Subí la portada con el botón «Subir imagen».']);
        }

        $before = MessageTemplates::saved();
        $templates = [];
        $errors = [];
        foreach (MessageTemplates::CATALOG as $key => $def) {
            $row = $data['templates'][$key] ?? null;
            if (! is_array($row)) {
                $templates[$key] = $before['templates'][$key];
                continue;
            }
            $body = trim(str_replace("\r\n", "\n", (string) ($row['body'] ?? '')));
            if ($unknown = MessageTemplates::unknownVariables($key, $body)) {
                $errors["templates.{$key}.body"] = sprintf(
                    '«%s» usa %s, que no existe en este mensaje. Podés usar: %s.',
                    $def['label'],
                    implode(', ', array_map(fn ($v) => '{'.$v.'}', $unknown)),
                    implode(', ', array_map(fn ($v) => '{'.$v.'}', $def['vars'])),
                );
            }
            $templates[$key] = [
                // Vacío o igual al de fábrica = de fábrica (así siguen las mejoras futuras).
                'body' => $body === '' || $body === $def['body'] ? null : $body,
                'cover' => (bool) ($row['cover'] ?? $before['templates'][$key]['cover']),
            ];
        }
        if ($errors) {
            throw ValidationException::withMessages($errors);
        }

        $saved = ['cover_image' => $cover !== '' ? $cover : null, 'templates' => $templates];
        MessageTemplates::save($saved);
        $this->audit($request, 'notification_templates.updated', 'setting', null, 'Mensajes', $before, $saved);

        return response()->json(['message' => 'Mensajes guardados.', 'data' => $this->payload()]);
    }

    /** Portada actual, pública (ruta fuera de /admin): la usa el panel para mostrarla. */
    public function cover()
    {
        $path = MessageTemplates::coverPath();
        abort_unless($path !== null, 404);

        return response()->file($path, ['Cache-Control' => 'public, max-age=300']);
    }

    private function payload(): array
    {
        $saved = MessageTemplates::saved();
        $templates = [];
        foreach (MessageTemplates::CATALOG as $key => $def) {
            $templates[] = [
                'key' => $key,
                'label' => $def['label'],
                'group' => $def['group'],
                'when' => $def['when'],
                'vars' => array_map(fn ($v) => ['name' => $v, 'description' => MessageTemplates::VARIABLES[$v] ?? $v], $def['vars']),
                'body' => $saved['templates'][$key]['body'] ?? $def['body'],
                'default_body' => $def['body'],
                'customized' => $saved['templates'][$key]['body'] !== null,
                'cover' => $saved['templates'][$key]['cover'],
            ];
        }

        return [
            'cover_image' => $saved['cover_image'],
            // La portada se ve por /api/notification-cover?v=… (el panel arma la URL con su base de API).
            'cover_version' => substr(md5((string) (MessageTemplates::coverPath() ?? '')), 0, 8),
            'has_cover' => MessageTemplates::coverPath() !== null,
            'max_length' => MessageTemplates::MAX_LENGTH,
            'templates' => $templates,
        ];
    }
}
