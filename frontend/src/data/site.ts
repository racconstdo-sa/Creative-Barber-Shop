import { formatPhone, phoneTel } from '../lib/phone'
import type { HomeButtonKey, SiteAnnouncement, SiteHome, SitePageHero, SitePageKey, SitePages, SiteTextPair, SiteHours, SiteHoursList, SiteLegalContent, SitePalette, SiteSettings } from '../types'

export const defaultPalette: SitePalette = {
  name: 'Clásica',
  ink: '#0C0C0D',
  coal: '#161617',
  bone: '#F2EEE6',
  paper: '#FAF8F2',
  brass: '#C6A664',
  concrete: '#8F8A80',
  line: '#2B2B2C',
}

export const palettePresets: { id: string; label: string; note: string; palette: SitePalette }[] = [
  {
    id: 'clasica',
    label: 'Clásica',
    note: 'Negro y latón',
    palette: defaultPalette,
  },
  {
    id: 'verde-bosque',
    label: 'Verde bosque',
    note: 'Verde profundo y oro',
    palette: {
      name: 'Verde bosque',
      ink: '#0C1512',
      coal: '#14201B',
      bone: '#EEF2EA',
      paper: '#F7F9F3',
      brass: '#A9C48B',
      concrete: '#879487',
      line: '#22332B',
    },
  },
  {
    id: 'terracota',
    label: 'Terracota',
    note: 'Tierra y cobre',
    palette: {
      name: 'Terracota',
      ink: '#1A1210',
      coal: '#261A16',
      bone: '#F6EEE7',
      paper: '#FBF6F0',
      brass: '#D08C61',
      concrete: '#9A8579',
      line: '#33241F',
    },
  },
  {
    id: 'azul-noche',
    label: 'Azul noche',
    note: 'Azul y acero',
    palette: {
      name: 'Azul noche',
      ink: '#0B1018',
      coal: '#141B26',
      bone: '#EBEFF5',
      paper: '#F6F8FB',
      brass: '#88B7E8',
      concrete: '#8791A0',
      line: '#222C3A',
    },
  },
  {
    id: 'vino',
    label: 'Vino',
    note: 'Borgoña y rosa',
    palette: {
      name: 'Vino',
      ink: '#170D12',
      coal: '#24151C',
      bone: '#F6ECEF',
      paper: '#FBF5F7',
      brass: '#D28C94',
      concrete: '#978087',
      line: '#33202A',
    },
  },
  {
    id: 'cafe',
    label: 'Café',
    note: 'Marrón y crema',
    palette: {
      name: 'Café',
      ink: '#14100C',
      coal: '#201A14',
      bone: '#F3EDE4',
      paper: '#FBF7F1',
      brass: '#C09A63',
      concrete: '#8F8172',
      line: '#30271D',
    },
  },
]

export function normalizePalette(palette?: Partial<SitePalette> | null): SitePalette {
  return { ...defaultPalette, ...(palette ?? {}) }
}

function normalizeLegalPage(page: unknown, fallback: { intro: string; blocks: { heading: string; body: string[] }[] }) {
  const p = page && typeof page === 'object' ? (page as Record<string, unknown>) : {}
  const blocks = Array.isArray(p.blocks) ? p.blocks : fallback.blocks
  return {
    intro: typeof p.intro === 'string' ? p.intro : fallback.intro,
    blocks: blocks.map((b, i) => {
      const block = b && typeof b === 'object' ? (b as Record<string, unknown>) : {}
      const fb = fallback.blocks[i] ?? { heading: '', body: [''] }
      const body = Array.isArray(block.body) ? block.body.filter((x): x is string => typeof x === 'string') : fb.body
      return {
        heading: typeof block.heading === 'string' ? block.heading : fb.heading,
        body: body.length ? body : [''],
      }
    }).filter((b) => b.heading || b.body.some((x) => x.trim())),
  }
}

export function normalizeLegal(legal?: Partial<SiteLegalContent> | null): SiteLegalContent {
  const l = legal ?? {}
  return {
    aviso: normalizeLegalPage(l.aviso, defaultLegalContent.aviso),
    privacidad: normalizeLegalPage(l.privacidad, defaultLegalContent.privacidad),
    terminos: normalizeLegalPage(l.terminos, defaultLegalContent.terminos),
  }
}

export function normalizeAnnouncement(a?: Partial<SiteAnnouncement> | null): SiteAnnouncement {
  const x = a ?? {}
  return {
    enabled: Boolean(x.enabled),
    text: typeof x.text === 'string' ? x.text : '',
    link_label: typeof x.link_label === 'string' ? x.link_label : '',
    link_url: typeof x.link_url === 'string' ? x.link_url : '',
  }
}

export const defaultAnnouncement: SiteAnnouncement = {
  enabled: false,
  text: '',
  link_label: '',
  link_url: '',
}

export const defaultLegalContent: SiteLegalContent = {
  aviso: {
    intro: '{name} es un studio de barbería independiente en {city}. Este aviso explica quién está detrás del sitio y cómo se usa.',
    blocks: [
      { heading: 'Quién está detrás', body: ['{legal_name}, con local en {address}, {city}.', 'Para cualquier consulta escribinos a {email} o llamanos al {phone}.'] },
      { heading: 'Uso del sitio', body: ['La información de servicios y precios puede cambiar sin aviso. El precio válido es el que se confirma al momento de reservar y se cobra en el studio.', 'Las imágenes del sitio son de referencia. El corte, el color y el resultado dependen del cabello de cada persona y del criterio del barbero.'] },
      { heading: 'Propiedad intelectual', body: ['La marca {name}, el logotipo, los textos y las fotografías propias son de uso exclusivo del studio. No se pueden reproducir sin autorización escrita.', 'Las fotografías de reemplazo usadas en esta versión de demostración provienen de Unsplash y se usan bajo su licencia libre.'] },
      { heading: 'Reservas y cancelaciones', body: ['Una reserva confirma una silla y un horario. Si no podés venir, cancelá o reprogramá desde Mi cuenta o por WhatsApp con al menos {cancellation_hours} horas de anticipación.', 'Si llegás más de quince minutos tarde, el turno puede acortarse o reprogramarse para no atrasar al siguiente cliente.'] },
    ],
  },
  privacidad: {
    intro: 'Guardamos lo mínimo necesario para atenderte y para que el programa de puntos funcione. Acá está el detalle, sin letra chiquita.',
    blocks: [
      { heading: 'Qué datos guardamos', body: ['Nombre, teléfono y correo cuando reservás o creás una cuenta. Si además comprás productos, guardamos el detalle del pedido.', 'Del historial de cortes guardamos servicio, barbero, fecha, monto y los puntos acreditados. No guardamos datos de tarjetas: los pagos se hacen en el studio.'] },
      { heading: 'Para qué los usamos', body: ['Para confirmar y recordar tu turno, avisarte si algo cambia y llevar el saldo de puntos.', 'Para responderte por WhatsApp o correo cuando nos escribís. No vendemos ni compartimos tus datos con terceros para publicidad.'] },
      { heading: 'Cuánto tiempo', body: ['Los datos de cuenta se conservan mientras la cuenta esté activa. El historial de puntos se guarda por dos años para poder resolver reclamos.', 'Podés pedir la eliminación de tu cuenta escribiendo a {email}. Los turnos ya realizados se conservan de forma agregada por obligación contable.'] },
      { heading: 'Cookies y almacenamiento local', body: ['Este sitio usa el almacenamiento local del navegador para mantener tu sesión, tu carrito y tus preferencias. No usamos cookies de publicidad.', 'Podés borrar esos datos desde la configuración de tu navegador; eso cerrará tu sesión y vaciará el carrito.'] },
      { heading: 'Tus derechos', body: ['Podés pedir acceso, corrección o eliminación de tus datos escribiendo a {email}. Te respondemos en un plazo razonable.'] },
    ],
  },
  terminos: {
    intro: 'El programa de puntos de {name} premia a quien vuelve. Estas son las reglas, cortas y claras.',
    blocks: [
      { heading: 'Cómo se ganan', body: ['Ganás {points_per_quetzal} punto(s) por cada quetzal pagado en servicios del studio. Un corte de Q150 suma {points_example_150} puntos.', 'Los puntos se acreditan cuando el barbero valida el QR del turno desde el panel. Si reservaste sin cuenta, el turno no suma puntos.', 'Las compras de productos no generan puntos. Las promociones o descuentos se aplican antes del cálculo.'] },
      { heading: 'Cómo se canjean', body: ['En Mi cuenta → Canjes elegís un premio y se descuentan los puntos. Te damos un código que mostrás en el studio.', 'Los canjes vencen a los 30 días de emitidos. No son acumulables con otras promociones ni canjeables por efectivo.', 'Un mismo turno no puede usar dos canjes a la vez. El canje se marca como usado cuando el barbero lo valida.'] },
      { heading: 'Vigencia y cambios', body: ['Los puntos no vencen mientras la cuenta esté activa y haya al menos una visita en los últimos doce meses.', 'Podemos ajustar el valor de los premios o las reglas del programa. Los cambios no afectan canjes ya emitidos.', 'Si detectamos uso indebido (códigos duplicados, cuentas falsas o validaciones sin servicio), podemos anular los puntos y suspender la cuenta.'] },
    ],
  },
}

/** Texto por defecto de cada botón de la página principal. */
export const defaultHomeButtons: Record<HomeButtonKey, string> = {
  hero_primary: 'Reservar cita',
  hero_secondary: 'Ver cortes y precios',
  studio: 'Conocé al equipo',
  services_primary: 'Reservar',
  services_secondary: 'Ver todos los servicios',
  gallery: 'Ver el archivo',
  team: 'Conocé al equipo',
  shop: 'Ver todo',
  cta: 'Reservar mi corte',
}

const emptyHome: SiteHome = {
  buttons: { ...defaultHomeButtons },
  hero_image: '',
  hero_eyebrow: '',
  hero_title: '',
  hero_text: '',
  hero_badges: [],
  hero_side_label: '',
  marquee: [],
  studio_image: '',
  studio_label: '',
  studio_title: '',
  studio_body: '',
  studio_badge_title: '',
  studio_badge_text: '',
  studio_stats: [],
  services_label: '',
  services_title: '',
  services_script: '',
  services_description: '',
  gallery_label: '',
  gallery_title: '',
  team_label: '',
  team_title: '',
  team_description: '',
  shop_label: '',
  shop_title: '',
  shop_description: '',
  location_label: '',
  location_title: '',
  location_note: '',
  location_image: '',
  location_script: '',
  location_caption: '',
  location_coords: '',
  reviews_label: '',
  reviews_title: '',
  cta_label: '',
  cta_title: '',
  cta_script: '',
  cta_watermark: '',
  cta_note: '',
}

export function normalizeHome(home?: Partial<SiteHome> | null): SiteHome {
  const h = (home ?? {}) as Record<string, unknown>
  const out = { ...emptyHome } as Record<string, unknown>
  for (const key of Object.keys(emptyHome)) {
    const fallback = (emptyHome as Record<string, unknown>)[key]
    const value = h[key]
    if (Array.isArray(fallback)) {
      out[key] = Array.isArray(value) ? value : []
    } else {
      out[key] = typeof value === 'string' ? value : ''
    }
  }
  const result = out as SiteHome
  const buttons = (h.buttons && typeof h.buttons === 'object' ? h.buttons : {}) as Record<string, unknown>
  result.buttons = Object.fromEntries(
    (Object.keys(defaultHomeButtons) as HomeButtonKey[]).map((key) => [key, typeof buttons[key] === 'string' ? (buttons[key] as string) : '']),
  ) as Record<HomeButtonKey, string>
  result.hero_badges = result.hero_badges.filter((x): x is string => typeof x === 'string')
  result.marquee = result.marquee.filter((x): x is string => typeof x === 'string')
  result.studio_stats = result.studio_stats
    .filter((x) => x && typeof x === 'object')
    .map((x) => ({ value: String(x.value ?? ''), label: String(x.label ?? ''), detail: String(x.detail ?? '') }))
  return result
}

export const pageKeys: SitePageKey[] = ['services', 'team', 'shop', 'gallery', 'contact', 'cart']

const str = (value: unknown) => (typeof value === 'string' ? value : '')

function normalizePairs(value: unknown): SiteTextPair[] {
  return Array.isArray(value)
    ? value.filter((x) => x && typeof x === 'object').map((x) => ({ title: str(x.title), text: str(x.text) }))
    : []
}

export function normalizePages(pages?: Partial<SitePages> | null): SitePages {
  const p = (pages ?? {}) as Record<string, unknown>
  const heroes = (p.heroes && typeof p.heroes === 'object' ? p.heroes : {}) as Record<string, Record<string, unknown> | undefined>
  const photo = (p.contact_photo && typeof p.contact_photo === 'object' ? p.contact_photo : {}) as Record<string, unknown>
  return {
    heroes: Object.fromEntries(
      pageKeys.map((key) => {
        const h = heroes[key] ?? {}
        const hero: SitePageHero = {
          eyebrow: str(h.eyebrow),
          title: str(h.title),
          script: str(h.script),
          description: str(h.description),
          image: str(h.image),
        }
        return [key, hero]
      }),
    ) as Record<SitePageKey, SitePageHero>,
    contact_photo: { image: str(photo.image), script: str(photo.script), text: str(photo.text) },
    contact_tips: normalizePairs(p.contact_tips),
    shop_steps: normalizePairs(p.shop_steps),
    gallery_footer: str(p.gallery_footer),
    booking_title: str(p.booking_title),
    booking_script: str(p.booking_script),
  }
}

/**
 * Valores de respaldo mientras carga la configuración del API. Van vacíos a
 * propósito: el nombre, los datos de contacto, los horarios, los textos y las
 * fotos se cargan desde /admin (Marca y contacto) y no viven en el código.
 */
export const defaultSiteSettings: SiteSettings = {
  name: '',
  short_name: '',
  legal_name: '',
  tagline: '',
  script_accent: '',
  claim: '',
  description: '',
  phone: '',
  phone_raw: '',
  whatsapp: '',
  email: '',
  address: '',
  city: '',
  maps_url: '',
  waze_url: '',
  instagram: '',
  instagram_handle: '',
  price_from: '',
  points_per_quetzal: 1,
  policies: {
    cancellation_hours: 2,
    same_day_lead_minutes: 20,
    slot_minutes: 30,
  },
  hours: [],
  hours_list: [],
  palette: defaultPalette,
  legal: defaultLegalContent,
  announcement: defaultAnnouncement,
  home: emptyHome,
  pages: normalizePages(null),
}

export type SiteConfig = {
  name: string
  shortName: string
  legalName: string
  tagline: string
  scriptAccent: string
  claim: string
  description: string
  phone: string
  phoneRaw: string
  whatsapp: string
  email: string
  address: string
  city: string
  mapsUrl: string
  wazeUrl: string
  instagram: string
  instagramHandle: string
  priceFrom: string
  pointsPerQuetzal: number
  cancellationHours: number
  /** La tienda se muestra al público (encendida y con productos visibles). */
  shopOpen: boolean
  /** La tienda acepta pedidos (interruptor global del admin). */
  shopEnabled: boolean
  hours: SiteHours[]
  hoursList: SiteHoursList[]
  palette: SitePalette
  legal: SiteLegalContent
  announcement: SiteAnnouncement
  home: SiteHome
  pages: SitePages
}

export function toSiteConfig(settings: SiteSettings): SiteConfig {
  return {
    name: settings.name || defaultSiteSettings.name,
    shortName: settings.short_name || defaultSiteSettings.short_name,
    legalName: settings.legal_name || defaultSiteSettings.legal_name,
    tagline: settings.tagline || defaultSiteSettings.tagline,
    scriptAccent: settings.script_accent || defaultSiteSettings.script_accent,
    claim: settings.claim || defaultSiteSettings.claim,
    description: settings.description || defaultSiteSettings.description,
    phone: formatPhone(settings.phone || defaultSiteSettings.phone),
    phoneRaw: phoneTel(settings.phone_raw || settings.phone || defaultSiteSettings.phone_raw),
    whatsapp: waNumber(settings.whatsapp || defaultSiteSettings.whatsapp),
    email: settings.email || defaultSiteSettings.email,
    address: settings.address || defaultSiteSettings.address,
    city: settings.city || defaultSiteSettings.city,
    mapsUrl: settings.maps_url || defaultSiteSettings.maps_url,
    wazeUrl: settings.waze_url || defaultSiteSettings.waze_url,
    instagram: settings.instagram || defaultSiteSettings.instagram,
    instagramHandle: settings.instagram_handle || defaultSiteSettings.instagram_handle,
    priceFrom: settings.price_from || defaultSiteSettings.price_from,
    pointsPerQuetzal: settings.points_per_quetzal || defaultSiteSettings.points_per_quetzal,
    cancellationHours: settings.policies?.cancellation_hours ?? defaultSiteSettings.policies!.cancellation_hours,
    shopOpen: settings.policies?.shop_available ?? true,
    shopEnabled: settings.policies?.shop_enabled ?? true,
    hours: settings.hours?.length ? settings.hours : defaultSiteSettings.hours,
    hoursList: settings.hours_list?.length ? settings.hours_list : defaultSiteSettings.hours_list,
    palette: normalizePalette(settings.palette),
    legal: normalizeLegal(settings.legal),
    announcement: normalizeAnnouncement(settings.announcement),
    home: normalizeHome(settings.home),
    pages: normalizePages(settings.pages),
  }
}

/**
 * Reemplaza datos como {name} o {price_from} por los de la configuración. Acepta también el
 * formato viejo con doble llave ({{name}}), así los textos ya guardados siguen andando.
 */
export function fillTokens(text: string, site: SiteConfig, extra: Record<string, string> = {}): string {
  const values: Record<string, string> = {
    ...extra,
    name: site.name,
    short_name: site.shortName,
    legal_name: site.legalName,
    tagline: site.tagline,
    email: site.email,
    phone: site.phone,
    address: site.address,
    city: site.city,
    price_from: site.priceFrom,
    instagram_handle: site.instagramHandle,
    points_per_quetzal: String(site.pointsPerQuetzal),
    cancellation_hours: String(site.cancellationHours),
  }
  return text.replace(/\{\{\s*(\w+)\s*\}\}|\{(\w+)\}/g, (match, doubled: string | undefined, single: string | undefined) => values[(doubled ?? single) as string] ?? match)
}

export const nav = [
  { label: 'Servicios', to: '/servicios' },
  { label: 'Galería', to: '/galeria' },
  { label: 'Equipo', to: '/equipo' },
  { label: 'Tienda', to: '/tienda' },
  { label: 'Puntos', to: '/cuenta' },
]

export const legalLinks = [
  { label: 'Aviso legal', to: '/aviso-legal' },
  { label: 'Privacidad', to: '/privacidad' },
  { label: 'Términos de puntos', to: '/terminos-puntos' },
]

/**
 * Número para wa.me: solo dígitos y con código de país (8 dígitos → 502…), igual que
 * WhatsAppService::normalize en el backend. Vacío si no sirve.
 */
export const waNumber = (phone?: string | null) => {
  let digits = String(phone ?? '').replace(/\D+/g, '').replace(/^0+/, '')
  if (digits.length === 8) digits = `502${digits}`
  return digits.length >= 10 && digits.length <= 15 ? digits : ''
}

/** Enlace para abrir un chat de WhatsApp (con mensaje opcional). Vacío si el número no sirve. */
export const waLink = (phone?: string | null, message?: string) => {
  const number = waNumber(phone)
  if (!number) return ''
  return message ? `https://wa.me/${number}?text=${encodeURIComponent(message)}` : `https://wa.me/${number}`
}
