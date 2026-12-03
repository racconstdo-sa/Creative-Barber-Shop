<?php

namespace App\Http\Controllers\Admin;

use App\Rules\GuatemalaPhone;
use App\Support\Phone;
use App\Models\Setting;
use Illuminate\Http\Request;

class SettingsController extends AdminController
{
    public function show()
    {
        return response()->json(['data' => ['customer_rules' => Setting::customerRules()] + Setting::site()]);
    }

    private function homeRules(): array
    {
        $rules = [
            'home' => ['sometimes', 'array'],
            'home.hero_badges' => ['sometimes', 'array', 'max:3'],
            'home.hero_badges.*' => ['nullable', 'string', 'max:80'],
            'home.marquee' => ['sometimes', 'array', 'max:12'],
            'home.marquee.*' => ['nullable', 'string', 'max:80'],
            'home.studio_stats' => ['sometimes', 'array', 'max:6'],
            'home.studio_stats.*.value' => ['nullable', 'string', 'max:10'],
            'home.studio_stats.*.label' => ['nullable', 'string', 'max:60'],
            'home.studio_stats.*.detail' => ['nullable', 'string', 'max:160'],
        ];
        $rules['home.buttons'] = ['sometimes', 'array'];
        foreach (array_keys(Setting::HOME_BUTTONS) as $button) {
            $rules["home.buttons.{$button}"] = ['sometimes', 'nullable', 'string', 'max:40'];
        }
        foreach (Setting::HOME_TEXT_FIELDS as $key => $max) {
            $rules["home.{$key}"] = ['sometimes', 'nullable', 'string', "max:{$max}"];
        }

        return $rules;
    }

    private function pagesRules(): array
    {
        $rules = [
            'pages' => ['sometimes', 'array'],
            'pages.heroes' => ['sometimes', 'array'],
            'pages.contact_photo' => ['sometimes', 'array'],
            'pages.contact_photo.image' => ['nullable', 'string', 'max:500'],
            'pages.contact_photo.script' => ['nullable', 'string', 'max:40'],
            'pages.contact_photo.text' => ['nullable', 'string', 'max:200'],
            'pages.contact_tips' => ['sometimes', 'array', 'max:6'],
            'pages.contact_tips.*.title' => ['nullable', 'string', 'max:60'],
            'pages.contact_tips.*.text' => ['nullable', 'string', 'max:300'],
            'pages.shop_steps' => ['sometimes', 'array', 'max:3'],
            'pages.shop_steps.*.title' => ['nullable', 'string', 'max:60'],
            'pages.shop_steps.*.text' => ['nullable', 'string', 'max:300'],
            'pages.gallery_footer' => ['sometimes', 'nullable', 'string', 'max:160'],
            'pages.booking_title' => ['sometimes', 'nullable', 'string', 'max:60'],
            'pages.booking_script' => ['sometimes', 'nullable', 'string', 'max:40'],
        ];
        foreach (Setting::PAGE_HEROES as $page) {
            $rules["pages.heroes.{$page}"] = ['sometimes', 'array'];
            $rules["pages.heroes.{$page}.eyebrow"] = ['nullable', 'string', 'max:80'];
            $rules["pages.heroes.{$page}.title"] = ['nullable', 'string', 'max:120'];
            $rules["pages.heroes.{$page}.script"] = ['nullable', 'string', 'max:40'];
            $rules["pages.heroes.{$page}.description"] = ['nullable', 'string', 'max:400'];
            $rules["pages.heroes.{$page}.image"] = ['nullable', 'string', 'max:500'];
        }

        return $rules;
    }

    /** Lista de {title, text}: recorta espacios y descarta filas vacías. */
    private function cleanPairs(array $rows): array
    {
        return array_values(array_filter(
            array_map(fn ($row) => [
                'title' => trim((string) ($row['title'] ?? '')),
                'text' => trim((string) ($row['text'] ?? '')),
            ], $rows),
            fn ($row) => $row['title'] !== '' || $row['text'] !== '',
        ));
    }

    public function update(Request $request)
    {
        $data = $request->validate($this->homeRules() + $this->pagesRules() + [
            'name' => ['required', 'string', 'max:80'],
            'short_name' => ['required', 'string', 'max:30'],
            'legal_name' => ['required', 'string', 'max:120'],
            'tagline' => ['nullable', 'string', 'max:160'],
            'script_accent' => ['nullable', 'string', 'max:60'],
            'claim' => ['nullable', 'string', 'max:200'],
            'description' => ['nullable', 'string', 'max:400'],
            'phone' => ['required', 'string', 'max:40', new GuatemalaPhone],
            'phone_raw' => ['nullable', 'string', 'max:40'],
            'whatsapp' => ['required', 'string', 'max:30', new GuatemalaPhone],
            'email' => ['required', 'email', 'max:120'],
            'address' => ['required', 'string', 'max:160'],
            'city' => ['required', 'string', 'max:80'],
            'maps_url' => ['nullable', 'url', 'max:500'],
            'waze_url' => ['nullable', 'url', 'max:500'],
            'instagram' => ['nullable', 'url', 'max:300'],
            'instagram_handle' => ['nullable', 'string', 'max:60'],
            'price_from' => ['required', 'string', 'max:20'],
            'code_prefix' => ['sometimes', 'nullable', 'string', 'regex:/^[A-Za-z]{2,4}$/'],
            'deposit' => ['sometimes', 'array'],
            'deposit.enabled' => ['sometimes', 'boolean'],
            'deposit.amount_cents' => ['sometimes', 'integer', 'min:500', 'max:100000'],
            'points_per_quetzal' => ['required', 'integer', 'min:1', 'max:100'],
            'hours' => ['nullable', 'array', 'max:10'],
            'hours.*.label' => ['required', 'string', 'max:60'],
            'hours.*.value' => ['required', 'string', 'max:60'],
            'hours_list' => ['nullable', 'array', 'max:10'],
            'hours_list.*.day' => ['required', 'string', 'max:30'],
            'hours_list.*.value' => ['required', 'string', 'max:60'],
            'palette' => ['sometimes', 'array'],
            'palette.name' => ['sometimes', 'string', 'max:40'],
            'palette.ink' => ['sometimes', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'palette.coal' => ['sometimes', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'palette.bone' => ['sometimes', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'palette.paper' => ['sometimes', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'palette.brass' => ['sometimes', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'palette.concrete' => ['sometimes', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'palette.line' => ['sometimes', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'customer_rules' => ['sometimes', 'array'],
            'customer_rules.no_show_limit' => ['sometimes', 'integer', 'min:0', 'max:20'],
            'customer_rules.no_show_window_days' => ['sometimes', 'integer', 'min:7', 'max:730'],
            'customer_rules.comeback_days' => ['sometimes', 'integer', 'min:0', 'max:365'],
            'customer_rules.review_request_hours' => ['sometimes', 'integer', 'min:0', 'max:72'],
            'customer_rules.birthday_points' => ['sometimes', 'integer', 'min:0', 'max:10000'],
            'announcement' => ['sometimes', 'array'],
            'announcement.enabled' => ['sometimes', 'boolean'],
            'announcement.text' => ['nullable', 'string', 'max:280'],
            'announcement.link_label' => ['nullable', 'string', 'max:60'],
            'announcement.link_url' => ['nullable', 'string', 'max:500'],
            'legal' => ['sometimes', 'array'],
            'legal.aviso' => ['sometimes', 'array'],
            'legal.privacidad' => ['sometimes', 'array'],
            'legal.terminos' => ['sometimes', 'array'],
            'legal.aviso.intro' => ['sometimes', 'string', 'max:1000'],
            'legal.privacidad.intro' => ['sometimes', 'string', 'max:1000'],
            'legal.terminos.intro' => ['sometimes', 'string', 'max:1000'],
            'legal.aviso.blocks' => ['sometimes', 'array', 'max:20'],
            'legal.privacidad.blocks' => ['sometimes', 'array', 'max:20'],
            'legal.terminos.blocks' => ['sometimes', 'array', 'max:20'],
            'legal.aviso.blocks.*.heading' => ['required_with:legal.aviso.blocks', 'string', 'max:120'],
            'legal.aviso.blocks.*.body' => ['required_with:legal.aviso.blocks', 'array', 'max:20'],
            'legal.aviso.blocks.*.body.*' => ['string', 'max:2000'],
            'legal.privacidad.blocks.*.heading' => ['required_with:legal.privacidad.blocks', 'string', 'max:120'],
            'legal.privacidad.blocks.*.body' => ['required_with:legal.privacidad.blocks', 'array', 'max:20'],
            'legal.privacidad.blocks.*.body.*' => ['string', 'max:2000'],
            'legal.terminos.blocks.*.heading' => ['required_with:legal.terminos.blocks', 'string', 'max:120'],
            'legal.terminos.blocks.*.body' => ['required_with:legal.terminos.blocks', 'array', 'max:20'],
            'legal.terminos.blocks.*.body.*' => ['string', 'max:2000'],
        ]);

        $current = Setting::site();
        $data['deposit'] = isset($data['deposit'])
            ? array_merge(Setting::deposit(), $data['deposit'])
            : ($current['deposit'] ?? Setting::deposit());

        if (array_key_exists('code_prefix', $data)) {
            $data['code_prefix'] = strtoupper((string) $data['code_prefix']);
        } elseif (isset($current['code_prefix'])) {
            $data['code_prefix'] = $current['code_prefix'];
        }
        $data['palette'] = isset($data['palette'])
            ? array_merge($current['palette'] ?? [], $data['palette'])
            : ($current['palette'] ?? []);

        $data['customer_rules'] = array_merge(
            Setting::customerRules(),
            array_map('intval', $data['customer_rules'] ?? []),
        );

        if (isset($data['announcement'])) {
            $data['announcement'] = array_merge($current['announcement'] ?? [], $data['announcement']);
        } else {
            $data['announcement'] = $current['announcement'] ?? [];
        }

        // Si el formulario no manda la página principal, se conserva la guardada.
        if (isset($data['home'])) {
            $home = array_merge($current['home'] ?? [], $data['home']);
            foreach (['hero_badges', 'marquee'] as $list) {
                if (isset($home[$list])) {
                    $home[$list] = array_values(array_filter(array_map(fn ($v) => trim((string) $v), $home[$list]), fn ($v) => $v !== ''));
                }
            }
            if (isset($home['studio_stats'])) {
                $home['studio_stats'] = array_values(array_filter(
                    array_map(fn ($row) => [
                        'value' => trim((string) ($row['value'] ?? '')),
                        'label' => trim((string) ($row['label'] ?? '')),
                        'detail' => trim((string) ($row['detail'] ?? '')),
                    ], $home['studio_stats']),
                    fn ($row) => $row['value'] !== '' || $row['label'] !== '' || $row['detail'] !== '',
                ));
            }
            if (isset($home['buttons']) && is_array($home['buttons'])) {
                $home['buttons'] = array_map(fn ($v) => trim((string) $v), array_intersect_key($home['buttons'], Setting::HOME_BUTTONS));
            }
            $data['home'] = array_map(fn ($v) => $v ?? '', $home);
        } else {
            $data['home'] = $current['home'] ?? [];
        }

        if (isset($data['pages'])) {
            $pages = array_replace_recursive($current['pages'] ?? [], $data['pages']);
            foreach (['contact_tips', 'shop_steps'] as $list) {
                if (isset($data['pages'][$list])) {
                    $pages[$list] = $this->cleanPairs($data['pages'][$list]);
                }
            }
            $data['pages'] = $pages;
        } else {
            $data['pages'] = $current['pages'] ?? [];
        }

        if (isset($data['legal'])) {
            $legal = $current['legal'] ?? [];
            foreach (['aviso', 'privacidad', 'terminos'] as $key) {
                if (isset($data['legal'][$key])) {
                    $legal[$key] = array_merge($legal[$key] ?? [], $data['legal'][$key]);
                }
            }
            $data['legal'] = $legal;
        } else {
            $data['legal'] = $current['legal'] ?? [];
        }

        // Teléfonos siempre +502: el visible con espacios, el de enlaces y el de WhatsApp sin ellos.
        $data['phone'] = Phone::format($data['phone']);
        $data['phone_raw'] = Phone::raw($data['phone']);
        $data['whatsapp'] = ltrim((string) Phone::raw($data['whatsapp']), '+');

        $site = Setting::saveSite($data);
        $this->audit($request, 'settings.updated', 'setting', null, 'site', $current, $site);

        return response()->json([
            'message' => 'Configuración guardada.',
            'data' => $site,
        ]);
    }
}
