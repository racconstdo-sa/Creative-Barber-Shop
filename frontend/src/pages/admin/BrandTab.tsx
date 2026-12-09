// Admin · BrandTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowPathIcon, CheckIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline'
import { useSettings } from '../../context/SettingsContext'
import { useToast } from '../../context/ToastContext'
import { defaultHomeButtons, defaultPalette, normalizeHome, normalizePages, normalizePalette, palettePresets } from '../../data/site'
import { api, ApiError } from '../../lib/api'
import type { CustomerRules, HomeButtonKey, SiteHours, SiteHoursList, SitePalette, SiteHome, SitePageKey, SitePages, SiteTextPair, SiteSettings } from '../../types'
import { Card, Collapsible, Field, IconButton, ImageField, SubTabs, TextArea, Toggle, clampInt, useRememberedTab } from './ui'
import { phoneTel } from '../../lib/phone'

export const defaultCustomerRules: CustomerRules = { no_show_limit: 3, no_show_window_days: 180, comeback_days: 28, review_request_hours: 2, birthday_points: 0 }

/* ------------------------------------------------------------------ */
/* Página principal: textos y fotos del inicio                         */
/* ------------------------------------------------------------------ */

const homeButtonFields: [HomeButtonKey, string][] = [
  ['hero_primary', 'Portada · principal'],
  ['hero_secondary', 'Portada · secundario'],
  ['studio', 'El studio'],
  ['services_primary', 'Servicios · principal'],
  ['services_secondary', 'Servicios · secundario'],
  ['gallery', 'Archivo'],
  ['team', 'Barberos'],
  ['shop', 'Tienda'],
  ['cta', 'Cierre'],
]

export function HomeContentCard({ home, onChange }: { home: SiteHome; onChange: (home: SiteHome) => void }) {
  const set = (patch: Partial<SiteHome>) => onChange({ ...home, ...patch })
  const text = (key: keyof SiteHome, label: string, hint?: string) => (
    <Field label={label} value={String(home[key] ?? '')} onChange={(value) => set({ [key]: value } as Partial<SiteHome>)} hint={hint} />
  )
  const area = (key: keyof SiteHome, label: string, rows = 2) => (
    <TextArea label={label} value={String(home[key] ?? '')} onChange={(value) => set({ [key]: value } as Partial<SiteHome>)} rows={rows} />
  )
  // Cada bloque del inicio se abre por separado; arranca abierta solo la portada.
  const group = (title: string, children: ReactNode) => (
    <Collapsible title={title} defaultOpen={title === 'Portada'}>
      {children}
    </Collapsible>
  )

  return (
    <Card
      title="Página principal"
      description="Todos los textos y fotos del inicio. Lo que dejes vacío no se muestra. En los títulos, cada salto de línea es un renglón. Podés usar {name}, {short_name}, {city}, {address}, {phone}, {price_from}, {instagram_handle} y {points_per_quetzal}. Los servicios, barberos, productos y fotos del archivo salen de sus propias secciones."
    >
      <div className="space-y-5">
        {group(
          'Portada',
          <>
            <ImageField label="Foto de portada" purpose="share" value={home.hero_image} onChange={(hero_image) => set({ hero_image })} />
            <div className="grid gap-4 sm:grid-cols-2">
              {text('hero_eyebrow', 'Línea superior')}
              {text('hero_side_label', 'Texto vertical lateral')}
            </div>
            {area('hero_title', 'Título grande (si queda vacío se usa el nombre)')}
            {area('hero_text', 'Texto junto a los botones')}
            <ListEditor
              title="Datos bajo la portada (máx. 3)"
              items={home.hero_badges}
              max={3}
              onChange={(hero_badges) => set({ hero_badges })}
            />
          </>,
        )}

        {group(
          'Botones',
          <>
            <p className="text-xs text-bone/40">Si dejás uno vacío se usa el texto de siempre (el botón nunca desaparece).</p>
            <div className="grid gap-4 sm:grid-cols-3">
              {homeButtonFields.map(([key, label]) => (
                <Field
                  key={key}
                  label={label}
                  value={home.buttons[key]}
                  placeholder={defaultHomeButtons[key]}
                  onChange={(value) => set({ buttons: { ...home.buttons, [key]: value } })}
                />
              ))}
            </div>
          </>,
        )}

        {group(
          'Cinta animada',
          <ListEditor title="Frases" items={home.marquee} max={12} onChange={(marquee) => set({ marquee })} />,
        )}

        {group(
          '01 · El studio',
          <>
            <ImageField label="Foto" value={home.studio_image} onChange={(studio_image) => set({ studio_image })} />
            <div className="grid gap-4 sm:grid-cols-2">
              {text('studio_label', 'Etiqueta')}
              {text('studio_badge_title', 'Sello (letra manuscrita)')}
              {text('studio_badge_text', 'Sello (texto chico)')}
            </div>
            {area('studio_title', 'Título')}
            {area('studio_body', 'Texto', 4)}
            <StatsEditor items={home.studio_stats} onChange={(studio_stats) => set({ studio_stats })} />
          </>,
        )}

        {group(
          '02 · Servicios destacados',
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              {text('services_label', 'Etiqueta')}
              {text('services_script', 'Acento manuscrito')}
            </div>
            {area('services_title', 'Título')}
            {area('services_description', 'Descripción')}
          </>,
        )}

        {group(
          '03 · Archivo (fotos de Galería)',
          <div className="grid gap-4 sm:grid-cols-2">
            {text('gallery_label', 'Etiqueta')}
            {text('gallery_title', 'Título')}
          </div>,
        )}

        {group(
          '04 · Barberos',
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              {text('team_label', 'Etiqueta')}
              {text('team_title', 'Título')}
            </div>
            {area('team_description', 'Descripción')}
          </>,
        )}

        {group(
          '05 · Tienda',
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              {text('shop_label', 'Etiqueta')}
              {text('shop_title', 'Título')}
            </div>
            {area('shop_description', 'Descripción')}
          </>,
        )}

        {group(
          '06 · Ubicación',
          <>
            <p className="text-xs text-bone/40">La dirección, la ciudad, los horarios y los enlaces salen de “Contacto y ubicación” y “Horarios”.</p>
            <ImageField label="Foto" value={home.location_image} onChange={(location_image) => set({ location_image })} />
            <div className="grid gap-4 sm:grid-cols-2">
              {text('location_label', 'Etiqueta')}
              {text('location_script', 'Texto manuscrito sobre la foto')}
              {text('location_caption', 'Texto chico sobre la foto')}
              {text('location_coords', 'Coordenadas', 'Ej. 14.6260, -90.5180')}
            </div>
            {area('location_title', 'Título')}
            {area('location_note', 'Nota al pie')}
          </>,
        )}

        {group(
          '07 · Reseñas (se muestra si hay reseñas publicadas)',
          <div className="grid gap-4 sm:grid-cols-2">
            {text('reviews_label', 'Etiqueta')}
            {area('reviews_title', 'Título')}
          </div>,
        )}

        {group(
          'Cierre',
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              {text('cta_label', 'Etiqueta')}
              {text('cta_script', 'Acento manuscrito')}
              {text('cta_watermark', 'Marca de agua de fondo')}
            </div>
            {area('cta_title', 'Título')}
            {area('cta_note', 'Nota al pie')}
          </>,
        )}
      </div>
    </Card>
  )
}

export const pageLabels: Record<SitePageKey, string> = {
  services: 'Servicios (/servicios)',
  team: 'Equipo (/equipo)',
  shop: 'Tienda (/tienda)',
  gallery: 'Galería (/galeria)',
  contact: 'Contacto (/contacto)',
  cart: 'Carrito (/carrito)',
}

export function PagesContentCard({ pages, onChange }: { pages: SitePages; onChange: (pages: SitePages) => void }) {
  const setHero = (key: SitePageKey, patch: Partial<SitePages['heroes'][SitePageKey]>) =>
    onChange({ ...pages, heroes: { ...pages.heroes, [key]: { ...pages.heroes[key], ...patch } } })
  const setPhoto = (patch: Partial<SitePages['contact_photo']>) =>
    onChange({ ...pages, contact_photo: { ...pages.contact_photo, ...patch } })

  return (
    <Card
      title="Páginas"
      description="Encabezado (foto y textos) de cada página interna, más los textos de contacto, tienda, galería y reserva. Mismos tokens que la página principal. Lo vacío no se muestra."
    >
      <div className="space-y-3">
        {(Object.keys(pageLabels) as SitePageKey[]).map((key) => {
          const hero = pages.heroes[key]
          return (
            <Collapsible key={key} title={pageLabels[key]} hint={hero.title || undefined}>
              <div className="space-y-4">
                <ImageField label="Foto de fondo" purpose="share" value={hero.image} onChange={(image) => setHero(key, { image })} />
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Línea superior" value={hero.eyebrow} onChange={(eyebrow) => setHero(key, { eyebrow })} />
                  <Field label="Título" value={hero.title} onChange={(title) => setHero(key, { title })} />
                  <Field label="Acento manuscrito" value={hero.script} onChange={(script) => setHero(key, { script })} />
                </div>
                <TextArea label="Descripción" value={hero.description} onChange={(description) => setHero(key, { description })} rows={2} />

                {key === 'contact' && (
                  <>
                    <ImageField label="Foto de la entrada" value={pages.contact_photo.image} onChange={(image) => setPhoto({ image })} />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Texto manuscrito sobre la foto" value={pages.contact_photo.script} onChange={(script) => setPhoto({ script })} />
                      <Field label="Texto sobre la foto" value={pages.contact_photo.text} onChange={(text) => setPhoto({ text })} />
                    </div>
                    <PairsEditor title="Cómo llegar (máx. 6)" items={pages.contact_tips} max={6} onChange={(contact_tips) => onChange({ ...pages, contact_tips })} />
                  </>
                )}

                {key === 'shop' && (
                  <PairsEditor title="Pasos del pedido (máx. 3)" items={pages.shop_steps} max={3} onChange={(shop_steps) => onChange({ ...pages, shop_steps })} />
                )}

                {key === 'gallery' && (
                  <Field
                    label="Pie del archivo"
                    value={pages.gallery_footer}
                    onChange={(gallery_footer) => onChange({ ...pages, gallery_footer })}
                    hint="{photos} se reemplaza por la cantidad de fotos."
                  />
                )}
              </div>
            </Collapsible>
          )
        })}

        <Collapsible title="Reserva confirmada" hint={pages.booking_title || undefined}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Título" value={pages.booking_title} onChange={(booking_title) => onChange({ ...pages, booking_title })} />
            <Field label="Acento manuscrito" value={pages.booking_script} onChange={(booking_script) => onChange({ ...pages, booking_script })} />
          </div>
        </Collapsible>
      </div>
    </Card>
  )
}

export function PairsEditor({ title, items, max, onChange }: { title: string; items: SiteTextPair[]; max: number; onChange: (items: SiteTextPair[]) => void }) {
  const update = (index: number, patch: Partial<SiteTextPair>) =>
    onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)))

  return (
    <div>
      <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">{title}</span>
      <div className="space-y-3">
        {items.map((item, index) => (
          <div key={index} className="grid items-end gap-2 sm:grid-cols-[1fr_2fr_auto]">
            <Field label="Título" value={item.title} onChange={(value) => update(index, { title: value })} />
            <Field label="Texto" value={item.text} onChange={(value) => update(index, { text: value })} />
            <button
              type="button"
              onClick={() => onChange(items.filter((_, i) => i !== index))}
              className="p-2 text-bone/40 hover:text-red-300"
              aria-label="Quitar"
            >
              <TrashIcon className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
      {items.length < max && (
        <button
          type="button"
          onClick={() => onChange([...items, { title: '', text: '' }])}
          className="mt-2 inline-flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/50 hover:text-brass"
        >
          <PlusIcon className="h-3.5 w-3.5" /> Agregar
        </button>
      )}
    </div>
  )
}

export function ListEditor({ title, items, max, onChange }: { title: string; items: string[]; max: number; onChange: (items: string[]) => void }) {
  return (
    <div>
      <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">{title}</span>
      <div className="space-y-2">
        {items.map((item, index) => (
          <div key={index} className="flex items-center gap-2">
            <input
              type="text"
              value={item}
              onChange={(event) => onChange(items.map((x, i) => (i === index ? event.target.value : x)))}
              className="field-light"
            />
            <button
              type="button"
              onClick={() => onChange(items.filter((_, i) => i !== index))}
              className="p-2 text-bone/40 hover:text-red-300"
              aria-label="Quitar"
            >
              <TrashIcon className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
      {items.length < max && (
        <button
          type="button"
          onClick={() => onChange([...items, ''])}
          className="mt-2 inline-flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/50 hover:text-brass"
        >
          <PlusIcon className="h-3.5 w-3.5" /> Agregar
        </button>
      )}
    </div>
  )
}

export function StatsEditor({ items, onChange }: { items: SiteHome['studio_stats']; onChange: (items: SiteHome['studio_stats']) => void }) {
  const update = (index: number, patch: Partial<SiteHome['studio_stats'][number]>) =>
    onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)))

  return (
    <div>
      <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Cifras (máx. 6)</span>
      <div className="space-y-3">
        {items.map((item, index) => (
          <div key={index} className="grid items-end gap-2 sm:grid-cols-[90px_1fr_2fr_auto]">
            <Field label="Cifra" value={item.value} onChange={(value) => update(index, { value })} />
            <Field label="Etiqueta" value={item.label} onChange={(label) => update(index, { label })} />
            <Field label="Detalle" value={item.detail} onChange={(detail) => update(index, { detail })} />
            <button
              type="button"
              onClick={() => onChange(items.filter((_, i) => i !== index))}
              className="p-2 text-bone/40 hover:text-red-300"
              aria-label="Quitar"
            >
              <TrashIcon className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
      {items.length < 6 && (
        <button
          type="button"
          onClick={() => onChange([...items, { value: '', label: '', detail: '' }])}
          className="mt-2 inline-flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/50 hover:text-brass"
        >
          <PlusIcon className="h-3.5 w-3.5" /> Agregar cifra
        </button>
      )}
    </div>
  )
}

// Pestañas de la página y qué campos de la configuración edita cada una (para marcar cambios
// sin guardar y para abrir la pestaña del campo que rechazó el servidor).
const brandTabs = [
  { key: 'identity', label: 'Identidad', fields: ['name', 'short_name', 'legal_name', 'tagline', 'script_accent', 'price_from', 'code_prefix', 'claim', 'description'] },
  { key: 'contact', label: 'Contacto y horarios', fields: ['phone', 'phone_raw', 'whatsapp', 'email', 'address', 'city', 'maps_url', 'waze_url', 'instagram', 'instagram_handle', 'points_per_quetzal', 'hours', 'hours_list'] },
  { key: 'home', label: 'Página principal', fields: ['home'] },
  { key: 'pages', label: 'Páginas', fields: ['pages'] },
  { key: 'rules', label: 'Reglas y seña', fields: ['deposit', 'customer_rules'] },
  { key: 'palette', label: 'Colores', fields: ['palette'] },
] as const satisfies readonly { key: string; label: string; fields: readonly (keyof SiteSettings)[] }[]

type BrandTabKey = (typeof brandTabs)[number]['key']
const brandTabKeys = brandTabs.map((t) => t.key)

export function BrandTab() {
  const { settings, apply } = useSettings()
  const { toast } = useToast()
  const [draft, setDraft] = useState<SiteSettings>(settings)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [section, setSection] = useRememberedTab<BrandTabKey>('brand', brandTabKeys)

  useEffect(() => {
    setDraft(settings)
  }, [settings])

  const set = (patch: Partial<SiteSettings>) => setDraft((current) => ({ ...current, ...patch }))
  const rules: CustomerRules = { ...defaultCustomerRules, ...draft.customer_rules }
  const setRules = (patch: Partial<CustomerRules>) => set({ customer_rules: { ...rules, ...patch } })

  const changed = (field: keyof SiteSettings) => JSON.stringify(draft[field] ?? null) !== JSON.stringify(settings[field] ?? null)
  const dirtyTabs = brandTabs.filter((t) => t.fields.some(changed)).map((t) => t.key)

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError(null)

    try {
      const result = await api.admin.updateSettings(draft)
      apply(result.data)
      toast(result.message)
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar la configuración.'
      setError(message)
      toast(message, 'error')
      // El campo con error puede estar en otra pestaña: se abre esa (p. ej. "home.hero_title" → Página principal).
      const field = cause instanceof ApiError ? Object.keys(cause.errors)[0]?.split('.')[0] : undefined
      const target = brandTabs.find((t) => (t.fields as readonly string[]).includes(field ?? ''))
      if (target) setSection(target.key)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={save} className="space-y-6">
      <SubTabs
        label="Secciones de marca y contacto"
        value={section}
        onChange={setSection}
        tabs={brandTabs.map((t) => ({ key: t.key, label: t.label, dirty: dirtyTabs.includes(t.key) }))}
      />

      {section === 'identity' && (
      <Card
        title="Identidad"
        description="El nombre se usa en el logo, el pie de página, los títulos y los mensajes de WhatsApp."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre de la barbería" value={draft.name} onChange={(value) => set({ name: value })} required />
          <Field label="Nombre corto" value={draft.short_name} onChange={(value) => set({ short_name: value })} required />
          <Field
            label="Razón social"
            value={draft.legal_name}
            onChange={(value) => set({ legal_name: value })}
            required
          />
          <Field label="Tagline" value={draft.tagline} onChange={(value) => set({ tagline: value })} />
          <Field
            label="Acento manuscrito"
            value={draft.script_accent}
            onChange={(value) => set({ script_accent: value })}
            hint="La frase en letra de carta del inicio."
          />
          <Field label="Precio desde" value={draft.price_from} onChange={(value) => set({ price_from: value })} required />
          <Field
            label="Prefijo de los códigos"
            value={draft.code_prefix ?? 'CB'}
            onChange={(value) => set({ code_prefix: value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4) })}
            hint="2 a 4 letras. Los turnos salen como CB-ABC123, los canjes CB-R-… y los pedidos CB-P-…. Los códigos ya emitidos no cambian."
          />
        </div>

        <div className="mt-4 grid gap-4">
          <TextArea label="Frase de portada" value={draft.claim} onChange={(value) => set({ claim: value })} rows={2} />
          <TextArea
            label="Descripción del sitio"
            value={draft.description}
            onChange={(value) => set({ description: value })}
            rows={3}
          />
        </div>
      </Card>
      )}

      {section === 'palette' && (
      <PaletteCard
        palette={normalizePalette(draft.palette)}
        onChange={(palette) => set({ palette })}
      />
      )}

      {section === 'contact' && (
      <>
      <Card title="Contacto y ubicación" description="Teléfono, correo, dirección y enlaces de mapa.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Teléfono" type="tel" value={draft.phone} onChange={(value) => set({ phone: value, phone_raw: phoneTel(value) })} required />
          <Field label="WhatsApp" type="tel" value={draft.whatsapp} onChange={(value) => set({ whatsapp: value })} required />
          <Field label="Correo" type="email" value={draft.email} onChange={(value) => set({ email: value })} required />
          <Field label="Dirección" value={draft.address} onChange={(value) => set({ address: value })} required />
          <Field label="Ciudad" value={draft.city} onChange={(value) => set({ city: value })} required />
          <Field label="Google Maps" value={draft.maps_url} onChange={(value) => set({ maps_url: value })} />
          <Field label="Waze" value={draft.waze_url} onChange={(value) => set({ waze_url: value })} />
          <Field label="Instagram (URL)" value={draft.instagram} onChange={(value) => set({ instagram: value })} />
          <Field
            label="Usuario de Instagram"
            value={draft.instagram_handle}
            onChange={(value) => set({ instagram_handle: value })}
          />
        </div>
      </Card>

      <Card title="Horarios y puntos" description="El horario resumido aparece en el pie; el detallado, en contacto.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Puntos por quetzal"
            type="number"
            value={String(draft.points_per_quetzal)}
            onChange={(value) => set({ points_per_quetzal: Math.max(1, Number(value) || 1) })}
            min={1}
            max={100}
          />
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <HoursEditor
            title="Horario resumido"
            items={draft.hours}
            firstKey="label"
            firstLabel="Días"
            onChange={(hours) => set({ hours })}
          />
          <DayHoursEditor items={draft.hours_list} onChange={(hours_list) => set({ hours_list })} />
        </div>
      </Card>
      </>
      )}

      {section === 'home' && <HomeContentCard home={normalizeHome(draft.home)} onChange={(home) => set({ home })} />}

      {section === 'pages' && <PagesContentCard pages={normalizePages(draft.pages)} onChange={(pages) => set({ pages })} />}

      {section === 'rules' && (
      <>
      <Card
        title="Seña en línea"
        description="Pide un pago con tarjeta (Recurrente) para confirmar la reserva y bajar las faltas. Necesita RECURRENTE_SECRET_KEY y RECURRENTE_WEBHOOK_SECRET en el servidor (ver README). Las reservas del equipo no piden seña."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Toggle
            checked={draft.deposit?.enabled ?? false}
            onChange={(enabled) => set({ deposit: { amount_cents: draft.deposit?.amount_cents ?? 5000, enabled } })}
            label="Pedir seña al reservar"
          />
          <Field
            label="Monto de la seña (Q)"
            value={String((draft.deposit?.amount_cents ?? 5000) / 100)}
            onChange={(value) => set({ deposit: { enabled: draft.deposit?.enabled ?? false, amount_cents: Math.max(500, Math.round((Number(value) || 0) * 100)) } })}
            hint="Mínimo Q5. Se descuenta de lo que paga en el local."
          />
        </div>
      </Card>

      <Card
        title="Reglas de clientes"
        description="Faltas reiteradas y el aviso de “ya te toca”. Poné 0 para apagar cada regla."
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field
            label="Faltas que bloquean"
            type="number"
            value={String(rules.no_show_limit)}
            onChange={(value) => setRules({ no_show_limit: clampInt(value, 0, 20) })}
            hint="Con este número de faltas, el cliente ya no puede reservar en línea y tiene que escribir por WhatsApp. Solo cuentan las que marca el equipo; los turnos que el sistema cierra solos no."
            min={0}
            max={20}
          />
          <Field
            label="Contar faltas de los últimos (días)"
            type="number"
            value={String(rules.no_show_window_days)}
            onChange={(value) => setRules({ no_show_window_days: clampInt(value, 7, 730) })}
            hint="Las faltas más viejas se perdonan solas."
            min={7}
            max={730}
          />
          <Field
            label="“Ya te toca” a los (días)"
            type="number"
            value={String(rules.comeback_days)}
            onChange={(value) => setRules({ comeback_days: clampInt(value, 0, 365) })}
            hint="Días desde el último corte para invitar a volver. Solo clientes con cuenta que no lo apagaron."
            min={0}
            max={365}
          />
          <Field
            label="Pedir reseña a las (horas)"
            type="number"
            value={String(rules.review_request_hours ?? 2)}
            onChange={(value) => setRules({ review_request_hours: clampInt(value, 0, 72) })}
            hint="Horas después de validar el turno para mandar el enlace de reseña. 0 lo apaga."
            min={0}
            max={72}
          />
          <Field
            label="Puntos de cumpleaños"
            type="number"
            value={String(rules.birthday_points ?? 0)}
            onChange={(value) => setRules({ birthday_points: clampInt(value, 0, 10000) })}
            hint="Se regalan el día del cumpleaños (si el cliente cargó la fecha). 0 = solo el saludo."
            min={0}
          />
        </div>
      </Card>
      </>
      )}

      {error && <p className="border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200">{error}</p>}

      {/* En celular va en un solo renglón (el detalle de cambios queda en el punto de cada pestaña). */}
      <div className="sticky bottom-4 z-10 flex items-center gap-3 border border-bone/15 bg-ink/95 p-3 backdrop-blur sm:flex-wrap sm:p-4">
        <button type="submit" disabled={saving} className="btn-brass shrink-0 disabled:opacity-50">
          {saving ? 'Guardando…' : 'Guardar'}
          <CheckIcon className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={() => setDraft(settings)} disabled={dirtyTabs.length === 0} className="btn-outline-light shrink-0 disabled:opacity-40">
          Descartar
        </button>
        <p className="hidden font-mono text-[9px] uppercase tracking-[0.14em] text-bone/35 sm:block">
          {dirtyTabs.length === 0
            ? 'Sin cambios'
            : `Cambios sin guardar en: ${brandTabs.filter((t) => dirtyTabs.includes(t.key)).map((t) => t.label).join(', ')}`}
        </p>
      </div>
    </form>
  )
}

export const paletteColorLabels: { key: Exclude<keyof SitePalette, 'name'>; label: string; note: string }[] = [
  { key: 'ink', label: 'Tinta', note: 'Fondos oscuros y texto principal' },
  { key: 'coal', label: 'Carbón', note: 'Superficies elevadas' },
  { key: 'bone', label: 'Hueso', note: 'Texto sobre fondos oscuros' },
  { key: 'paper', label: 'Papel', note: 'Fondos claros de contenido' },
  { key: 'brass', label: 'Latón', note: 'Acentos, botones y detalles' },
  { key: 'concrete', label: 'Concreto', note: 'Textos secundarios' },
  { key: 'line', label: 'Línea', note: 'Bordes y separadores' },
]

export function PaletteCard({
  palette,
  onChange,
}: {
  palette: SitePalette
  onChange: (palette: SitePalette) => void
}) {
  const { toast } = useToast()

  const change = (next: SitePalette, message: string) => {
    onChange(next)
    toast(message, 'info')
  }

  const setColor = (key: Exclude<keyof SitePalette, 'name'>, value: string) => {
    onChange(normalizePalette({ ...palette, name: 'Personalizada', [key]: value }))
  }

  return (
    <Card
      title="Paleta de colores"
      description="Elegí un conjunto listo o ajustá color por color. La vista previa se actualiza al instante; los cambios se aplican al sitio cuando guardes."
    >
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="min-w-0">
          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-brass">Conjuntos listos</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {palettePresets.map((preset) => {
              const active = preset.palette.name === palette.name
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => change({ ...preset.palette }, `Paleta ${preset.label} elegida. Guardá para aplicarla.`)}
                  className={`flex items-center gap-3 border p-3 text-left transition-colors ${
                    active ? 'border-brass bg-brass/10' : 'border-bone/15 hover:border-bone/40'
                  }`}
                >
                  <span className="flex shrink-0 overflow-hidden border border-bone/20">
                    {[preset.palette.ink, preset.palette.bone, preset.palette.brass].map((color) => (
                      <span key={color} className="h-8 w-5" style={{ backgroundColor: color }} />
                    ))}
                  </span>
                  <span className="min-w-0">
                    <span className={`block font-mono text-[10px] uppercase tracking-[0.14em] ${active ? 'text-brass' : 'text-bone/70'}`}>
                      {preset.label}
                    </span>
                    <span className="mt-0.5 block text-[10px] text-bone/35">{preset.note}</span>
                  </span>
                  {active && <CheckIcon className="ml-auto h-4 w-4 shrink-0 text-brass" />}
                </button>
              )
            })}
          </div>

          <div className="mt-6 border-t border-bone/10 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-brass">Ajuste fino</p>
              <button
                type="button"
                onClick={() => change({ ...defaultPalette }, 'Paleta original restablecida. Guardá para aplicarla.')}
                className="inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/40 hover:text-bone"
              >
                <ArrowPathIcon className="h-3.5 w-3.5" />
                Restablecer original
              </button>
            </div>

            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {paletteColorLabels.map(({ key, label, note }) => (
                <ColorRow
                  key={key}
                  label={label}
                  note={note}
                  value={palette[key]}
                  onChange={(value) => setColor(key, value)}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="border border-bone/15 p-4" style={{ backgroundColor: palette.ink, color: palette.bone }}>
          <p className="font-mono text-[9px] uppercase tracking-[0.16em]" style={{ color: palette.brass }}>
            Vista previa
          </p>
          <p className="mt-4 font-script text-3xl leading-none">Tu barbería</p>
          <p className="mt-2 text-xs" style={{ color: palette.concrete }}>
            Corte limpio, actitud.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <span
              className="px-3 py-2 font-mono text-[9px] uppercase tracking-[0.14em]"
              style={{ backgroundColor: palette.brass, color: palette.ink }}
            >
              Reservar
            </span>
            <span
              className="border px-3 py-2 font-mono text-[9px] uppercase tracking-[0.14em]"
              style={{ borderColor: palette.line, color: palette.bone }}
            >
              Servicios
            </span>
          </div>
          <div className="mt-5 p-3" style={{ backgroundColor: palette.paper, color: palette.ink }}>
            <p className="font-display text-sm font-bold">Corte clásico</p>
            <p className="mt-1 font-mono text-[10px]" style={{ color: palette.brass }}>
              Q150 · +150 pts
            </p>
          </div>
        </div>
      </div>
    </Card>
  )
}

export function ColorRow({
  label,
  note,
  value,
  onChange,
}: {
  label: string
  note: string
  value: string
  onChange: (value: string) => void
}) {
  const [text, setText] = useState(value)

  useEffect(() => {
    setText(value)
  }, [value])

  const updateText = (raw: string) => {
    const next = raw.startsWith('#') ? raw : `#${raw}`
    setText(next)
    if (/^#[0-9a-fA-F]{6}$/.test(next)) onChange(next.toUpperCase())
  }

  return (
    <div className="flex items-center gap-3 border border-bone/12 bg-white/[0.02] p-2.5">
      <label
        className="relative h-10 w-10 shrink-0 cursor-pointer overflow-hidden border border-bone/25"
        style={{ backgroundColor: value }}
        title={`Elegir color de ${label}`}
      >
        <input
          type="color"
          value={value}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
          aria-label={`Color ${label}`}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
      <div className="min-w-0 flex-1">
        <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-bone/70">{label}</p>
        <p className="mt-0.5 truncate text-[10px] text-bone/30">{note}</p>
      </div>
      <input
        type="text"
        value={text}
        onChange={(event) => updateText(event.target.value)}
        onBlur={() => setText(value)}
        maxLength={7}
        spellCheck={false}
        aria-label={`Hex de ${label}`}
        className="w-[86px] shrink-0 border border-bone/15 bg-ink px-2 py-1.5 font-mono text-[10px] uppercase text-bone/75 focus:border-brass focus:outline-none"
      />
    </div>
  )
}

export function HoursEditor({
  title,
  items,
  firstKey,
  firstLabel,
  onChange,
}: {
  title: string
  items: SiteHours[]
  firstKey: 'label' | 'value'
  firstLabel: string
  onChange: (items: SiteHours[]) => void
}) {
  const update = (index: number, patch: Partial<SiteHours>) =>
    onChange(items.map((item, position) => (position === index ? { ...item, ...patch } : item)))

  return (
    <div className="border border-bone/15 p-4">
      <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-brass">{title}</p>
      <div className="mt-3 space-y-3">
        {items.map((item, index) => (
          <div key={index} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
            <Field
              label={firstLabel}
              value={firstKey === 'label' ? item.label : item.value}
              onChange={(value) =>
                update(index, firstKey === 'label' ? { label: value } : { value })
              }
            />
            <Field
              label={firstKey === 'label' ? 'Horario' : 'Días'}
              value={firstKey === 'label' ? item.value : item.label}
              onChange={(value) =>
                update(index, firstKey === 'label' ? { value } : { label: value })
              }
            />
            <IconButton
              label="Quitar"
              onClick={() => onChange(items.filter((_, position) => position !== index))}
            >
              <TrashIcon className="h-4 w-4" />
            </IconButton>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() =>
          onChange([...items, firstKey === 'label' ? { label: '', value: '' } : { label: '', value: '' }])
        }
        className="mt-3 inline-flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.14em] text-brass hover:text-bone"
      >
        <PlusIcon className="h-3.5 w-3.5" />
        Agregar fila
      </button>
    </div>
  )
}

export function DayHoursEditor({ items, onChange }: { items: SiteHoursList[]; onChange: (items: SiteHoursList[]) => void }) {
  const update = (index: number, patch: Partial<SiteHoursList>) =>
    onChange(items.map((item, position) => (position === index ? { ...item, ...patch } : item)))

  return (
    <div className="border border-bone/15 p-4">
      <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-brass">Horario por día</p>
      <div className="mt-3 space-y-3">
        {items.map((item, index) => (
          <div key={index} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
            <Field label="Día" value={item.day} onChange={(value) => update(index, { day: value })} />
            <Field label="Horario" value={item.value} onChange={(value) => update(index, { value })} />
            <IconButton
              label="Quitar"
              onClick={() => onChange(items.filter((_, position) => position !== index))}
            >
              <TrashIcon className="h-4 w-4" />
            </IconButton>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => onChange([...items, { day: '', value: '' }])}
        className="mt-3 inline-flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.14em] text-brass hover:text-bone"
      >
        <PlusIcon className="h-3.5 w-3.5" />
        Agregar día
      </button>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Servicios                                                           */
/* ------------------------------------------------------------------ */
