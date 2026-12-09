/** Categoría de servicios (se administra en Admin → Servicios). */
export type ServiceCategory = {
  id: number
  slug: string
  name: string
  description: string | null
  sort: number
}

export type Service = {
  id: number
  slug: string
  name: string
  description: string
  duration_min: number
  price_cents: number
  category_id: number | null
  category: Pick<ServiceCategory, 'id' | 'slug' | 'name'> | null
  is_featured: boolean
}

export type Barber = {
  id: number
  slug: string
  name: string
  title: string
  bio: string
  photo_url: string
  instagram: string
  /** Promedio de reseñas publicadas (null si no tiene). */
  rating_avg?: number | null
  rating_count?: number
}

export type Product = {
  id: number
  slug: string
  name: string
  description: string
  price_cents: number
  image_url: string
  category: string
  stock: number
}

export type Reward = {
  id: number
  slug: string
  name: string
  description: string
  points_cost: number
  stock: number | null
}

export type AppointmentStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'no_show'

export type Appointment = {
  code: string
  status: AppointmentStatus
  date: string
  start_time: string
  end_time: string
  price_cents: number
  deposit_cents?: number
  deposit_status?: 'pending' | 'paid' | 'expired' | null
  points_awarded: number
  checked_in_at: string | null
  payment_method?: PaymentMethod | null
  /** N.º de comprobante (tarjeta o transferencia). */
  payment_reference?: string | null
  paid_cents?: number | null
  tip_cents?: number
  paid_at?: string | null
  /** Solo en turnos propios: enlace privado /turno/{token}. */
  manage_token?: string
  customer_name: string
  customer_phone?: string
  notes?: string | null
  service: Service
  /** Registrado sin cita con el QR del cliente. */
  walk_in?: boolean
  /** Servicios agregados en la silla; price_cents ya los incluye. */
  extras?: AppointmentExtra[]
  barber: Barber
}

export type AppointmentExtra = { id: number; service_id: number | null; name: string; price_cents: number; duration_min: number }

/** Lo que ve el barbero al escanear, antes de validar. */
export type BarberLookup = {
  appointment: Appointment & { points_expected?: number }
  customer_has_account: boolean
  /** checkin: se puede validar (y ajustar); add_extras: ya validado hoy, se pueden agregar servicios. */
  action: 'checkin' | 'add_extras'
  points_per_quetzal: number
  next_appointment: { start_time: string; customer_name: string } | null
  services: { id: number; name: string; price_cents: number; duration_min: number }[]
}

/** QR de cliente escaneado en el panel (llega sin cita). */
export type BarberClientLookup = {
  client: { name: string; phone: string | null; member_code: string; points: number }
  today_appointment: { code: string; start_time: string; service: string | null; barber: string | null } | null
  points_per_quetzal: number
  services: BarberLookup['services']
  /** Solo para administración sin barbero propio: elegir quién lo atendió. */
  barbers: { id: number; name: string }[]
}

export type CheckinAdjust = { service_id?: number; extra_service_ids?: number[] }

/** Medios que entran a la caja ese día. */
export type CashMethod = 'cash' | 'card' | 'transfer'
/** Incluye prepagos ya cobrados (paquete, tarjeta de regalo). */
export type PaymentMethod = CashMethod | 'package' | 'gift_card'

export type Redemption = {
  code: string
  status: 'pending' | 'used' | 'expired' | 'cancelled'
  points_spent: number
  expires_at: string | null
  used_at: string | null
  reward: Pick<Reward, 'id' | 'name' | 'description'>
}

/** Canje visto por el equipo: quién canjeó, qué premio, cuándo se entregó y quién lo aplicó. */
export type StaffRedemption = {
  id: number
  code: string
  status: Redemption['status']
  points_spent: number
  created_at: string | null
  expires_at: string | null
  used_at: string | null
  reward_name: string | null
  customer_name: string | null
  customer_phone: string | null
  barber_name: string | null
  used_by_name: string | null
}

export type RedemptionFilters = {
  date_from?: string
  date_to?: string
  status?: Redemption['status'] | ''
  barber_id?: number | ''
  q?: string
  page?: number
}

export type RedemptionsPage = {
  data: StaffRedemption[]
  meta: { current_page: number; last_page: number; total: number }
  summary: { redemptions: number; points: number; used: number; pending: number }
}

export type Transaction = {
  id: number
  points: number
  reason: string
  created_at: string
}

export type User = {
  id: number
  name: string
  email: string
  phone: string | null
  role: 'client' | 'barber' | 'receptionist' | 'admin'
  barber_id: number | null
  points: number
  permissions?: string[]
  email_verified?: boolean
  comeback_reminders?: boolean
  barber_alerts?: boolean
  marketing_opt_out?: boolean
  birthday?: string | null
}

export type AccountData = {
  user: User
  balance: number
  /** QR fijo del cliente (identificación): sirve si llega sin cita. Null para cuentas del equipo. */
  member_code?: string | null
  upcoming: Appointment[]
  history: Appointment[]
  transactions: Transaction[]
  redemptions: Redemption[]
  rewards: Reward[]
  orders: Order[]
  packages?: CustomerPackageInfo[]
}

export type OrderItem = {
  name: string
  quantity: number
  unit_price_cents: number
  line_total_cents: number
}

export type OrderStatus = 'pending' | 'ready' | 'delivered' | 'cancelled'

export type Order = {
  code: string
  status: OrderStatus
  subtotal_cents?: number
  discount_cents?: number
  coupon_code?: string | null
  total_cents: number
  created_at: string
  items: OrderItem[]
  customer_name?: string
  customer_phone?: string
  customer_email?: string
  notes?: string | null
}

export type AdminOrder = Order & {
  id: number
  user_id: number | null
  payment_method?: PaymentMethod | null
  /** N.º de transferencia o autorización de tarjeta. */
  payment_reference?: string | null
  paid_at?: string | null
  updated_at: string
}

export type AdminReward = Reward & {
  is_active: boolean
  sort: number
}

export type SlotDay = {
  date: string
  weekday: number
  available: boolean
  /** El barbero trabaja ese día (si no hay lugar, se puede anotar en la lista de espera). */
  works?: boolean
  /** Feriado o cierre del local. */
  closed?: boolean
}

export type Agenda = {
  date: string
  barber: { id: number; name: string; slug: string } | null
  appointments: (Appointment & { customer_no_shows?: number })[]
  /** Canjes aplicados ese día (los del barbero). */
  redemptions?: StaffRedemption[]
  summary: {
    total: number
    completed: number
    pending: number
    revenue_cents: number
    paid_cents?: number
    tips_cents?: number
    unpaid?: number
  }
}

export type SiteHours = { label: string; value: string }

export type SiteHoursList = { day: string; value: string }

export type SitePalette = {
  name: string
  ink: string
  coal: string
  bone: string
  paper: string
  brass: string
  concrete: string
  line: string
}

export type LegalBlock = { heading: string; body: string[] }
export type LegalPageContent = { intro: string; blocks: LegalBlock[] }
export type SiteLegalContent = {
  aviso: LegalPageContent
  privacidad: LegalPageContent
  terminos: LegalPageContent
}
export type SiteAnnouncement = {
  enabled: boolean
  text: string
  link_label: string
  link_url: string
}

export type SiteSettings = {
  name: string
  short_name: string
  legal_name: string
  tagline: string
  script_accent: string
  claim: string
  description: string
  phone: string
  phone_raw: string
  whatsapp: string
  email: string
  address: string
  city: string
  maps_url: string
  waze_url: string
  instagram: string
  instagram_handle: string
  price_from: string
  /** Prefijo de los códigos de turno/canje/pedido (2 a 4 letras). */
  code_prefix?: string
  points_per_quetzal: number
  policies?: {
    cancellation_hours: number
    same_day_lead_minutes: number
    slot_minutes: number
    /** Seña en línea vigente (0 = no se pide). */
    deposit_cents?: number
    /** Interruptor global de la tienda (Admin → Tienda). */
    shop_enabled?: boolean
    /** Tienda encendida y con al menos un producto visible. */
    shop_available?: boolean
  }
  /** Configuración de la seña (Admin). Solo se cobra si además Recurrente está configurado. */
  deposit?: { enabled: boolean; amount_cents: number }
  hours: SiteHours[]
  hours_list: SiteHoursList[]
  palette: SitePalette
  legal?: SiteLegalContent
  announcement?: SiteAnnouncement
  customer_rules?: CustomerRules
  home?: SiteHome
  pages?: SitePages
}

export type SitePageKey = 'services' | 'team' | 'shop' | 'gallery' | 'contact' | 'cart'

export type SitePageHero = { eyebrow: string; title: string; script: string; description: string; image: string }

export type SiteTextPair = { title: string; text: string }

/** Encabezados y textos de las páginas internas (Admin → Marca y contacto → Páginas). */
export type SitePages = {
  heroes: Record<SitePageKey, SitePageHero>
  contact_photo: { image: string; script: string; text: string }
  contact_tips: SiteTextPair[]
  shop_steps: SiteTextPair[]
  gallery_footer: string
  booking_title: string
  booking_script: string
}

export type SiteHomeStat = { value: string; label: string; detail: string }

/** Textos y fotos de la página principal. Los textos aceptan tokens como {name}. */
export type HomeButtonKey =
  | 'hero_primary'
  | 'hero_secondary'
  | 'studio'
  | 'services_primary'
  | 'services_secondary'
  | 'gallery'
  | 'team'
  | 'shop'
  | 'cta'

export type SiteHome = {
  /** Textos de los botones; vacío = texto por defecto. */
  buttons: Record<HomeButtonKey, string>
  hero_image: string
  hero_eyebrow: string
  hero_title: string
  hero_text: string
  hero_badges: string[]
  hero_side_label: string
  marquee: string[]
  studio_image: string
  studio_label: string
  studio_title: string
  studio_body: string
  studio_badge_title: string
  studio_badge_text: string
  studio_stats: SiteHomeStat[]
  services_label: string
  services_title: string
  services_script: string
  services_description: string
  gallery_label: string
  gallery_title: string
  team_label: string
  team_title: string
  team_description: string
  shop_label: string
  shop_title: string
  shop_description: string
  location_label: string
  location_title: string
  location_note: string
  location_image: string
  location_script: string
  location_caption: string
  location_coords: string
  reviews_label: string
  reviews_title: string
  cta_label: string
  cta_title: string
  cta_script: string
  cta_watermark: string
  cta_note: string
}

export type CustomerRules = {
  /** Faltas que bloquean la reserva en línea (0 = sin límite). */
  no_show_limit: number
  /** Días hacia atrás en los que se cuentan las faltas. */
  no_show_window_days: number
  /** Días desde el último corte para el aviso "ya te toca" (0 = apagado). */
  comeback_days: number
  /** Horas después del corte para pedir la reseña (0 = apagado). */
  review_request_hours?: number
  /** Puntos de regalo el día del cumpleaños (0 = solo el saludo). */
  birthday_points?: number
}

export type GalleryItem = {
  id: number
  image_url: string
  caption: string | null
  tag: string | null
}

export type AdminService = Service & { is_active: boolean; sort: number }

export type AdminServicePayload = Partial<Omit<AdminService, 'category'>> & { service_category_id?: number | null }

export type AdminServiceCategory = ServiceCategory & { is_active: boolean; services_count: number }

export type AdminBarber = Barber & {
  work_days: number[]
  start_time: string
  end_time: string
  /** % del servicio cobrado que le corresponde al barbero (la propina va completa). */
  commission_percent: number
  /** Horario por día ("0" = domingo … "6" = sábado; null = no trabaja). Null = horario simple. */
  schedule?: Record<string, { start: string; end: string; breaks?: { start: string; end: string }[] } | null> | null
  is_active: boolean
  sort: number
}

export type AdminBarberBlock = {
  id: number
  barber_id: number
  barber_name?: string
  date: string
  start_time: string | null
  end_time: string | null
  reason: string | null
}

export type AdminProduct = Product & {
  sku?: string | null
  supplier?: string | null
  cost_cents?: number
  reorder_point?: number
  margin_cents?: number
  inventory_value_cents?: number
  low_stock?: boolean
  /** El costo (última compra) iguala o supera el precio de venta: hay que subir el precio. */
  price_alert?: boolean
  is_active: boolean
  archived_at?: string | null
  /** available = a la venta, sold_out = publicado sin stock, hidden = oculto al público, archived = retirado. */
  availability: ProductAvailability
  sort: number
}

export type ProductAvailability = 'available' | 'sold_out' | 'hidden' | 'archived'

export type AdminPurchase = {
  id: number
  document_number: string
  supplier: string | null
  purchased_at: string
  has_document: boolean
  document_name: string | null
  total_cost_cents: number
  note: string | null
  user: { id: number; name: string } | null
  items: { id: number; product_id: number; product_name: string | null; quantity: number; unit_cost_cents: number; line_total_cents: number }[]
  units: number
  created_at: string | null
}

/** Venta de la tienda (pedido entregado y cobrado), para Admin > Tienda. */
export type AdminSale = {
  id: number
  code: string
  customer_name: string
  paid_at: string | null
  payment_method: PaymentMethod | null
  payment_reference: string | null
  total_cents: number
  discount_cents: number
  units: number
  items: { id: number; product_id: number | null; name: string; quantity: number; line_total_cents: number }[]
}

export type SalesSummary = { sales: number; units: number; total_cents: number }

export type PurchasesSummary = { purchases: number; units: number; total_cost_cents: number }

/** Filtros de Compras y Ventas en Admin > Tienda (vacío = sin filtrar). */
export type ShopListFilters = { date_from?: string; date_to?: string; product_id?: string; q?: string; payment_method?: string }

export type PriceAlert = { product_id: number; name: string; price_cents: number; cost_cents: number; previous_cost_cents: number }

export type ShopState = { enabled: boolean; available: boolean; visible_products: number }

export type AdminGalleryItem = GalleryItem & { sort: number; is_active: boolean }

export type AdminAppointment = {
  id: number
  code: string
  status: AppointmentStatus
  /** No asistió marcado por el sistema (turno vencido sin validar): no cuenta como falta. */
  auto_closed?: boolean
  payment_method?: PaymentMethod | null
  paid_cents?: number | null
  tip_cents?: number
  paid_at?: string | null
  date: string
  start_time: string
  end_time: string
  price_cents: number
  points_awarded: number
  points_expected: number
  checked_in_at: string | null
  customer_name: string
  customer_phone: string | null
  customer_email: string | null
  notes: string | null
  user_id: number | null
  /** Faltas recientes del cliente (por cuenta o teléfono). */
  customer_no_shows?: number
  service_id: number
  barber_id: number
  service: Pick<Service, 'id' | 'slug' | 'name' | 'description' | 'duration_min' | 'price_cents' | 'category' | 'is_featured'> | null
  barber: Pick<Barber, 'id' | 'slug' | 'name' | 'title' | 'bio' | 'photo_url' | 'instagram'> | null
  user?: { id: number; name: string; email: string; phone: string | null } | null
}

/** Datos de paginación que devuelven los listados del admin. */
export type PageMeta = { current_page: number; last_page: number; per_page: number; total: number }

export type AdminAppointmentList = {
  data: AdminAppointment[]
  meta: { current_page: number; last_page: number; per_page: number; total: number }
  filters: {
    barbers: { id: number; name: string; slug: string; is_active: boolean }[]
    services: { id: number; name: string; slug: string; is_active: boolean }[]
    statuses: AppointmentStatus[]
  }
}

export type AdminDashboard = {
  date: string
  week: { start: string; end: string }
  kpis: {
    appointments_today: Record<AppointmentStatus | 'total', number>
    appointments_week: { total: number; completed: number; cancelled: number; no_show: number }
    revenue_today_cents: number
    revenue_week_cents: number
    points_awarded_today: number
    points_awarded_week: number
    points_redeemed_week: number
    orders: Record<OrderStatus, number>
    redemptions_pending: number
    clients: number
  }
  alerts: {
    low_stock: AdminProduct[]
    price_alerts?: AdminProduct[]
    pending_orders: AdminOrder[]
  }
  today: {
    upcoming: AdminAppointment[]
    recent_checkins: AdminAppointment[]
  }
}

export type AdminClient = {
  id: number
  name: string
  email: string
  phone: string | null
  role: 'client' | 'barber' | 'admin'
  created_at: string | null
  points_balance: number
  appointments_count: number
  completed_appointments_count: number
  orders_count: number
  no_show_count?: number
}

export type AdminClientDetail = {
  client: {
    id: number
    name: string
    email: string
    phone: string | null
    role: 'client' | 'barber' | 'admin'
    barber_id: number | null
    created_at: string | null
    points_balance: number
  }
  stats: {
    appointments: number
    completed_appointments: number
    orders: number
    total_spent_cents: number
    no_shows?: number
    no_show_blocked?: boolean
    last_visit: string | null
  }
  appointments: AdminAppointment[]
  orders: AdminOrder[]
  transactions: Transaction[]
  redemptions: (Redemption & { id: number; created_at: string | null })[]
}

export type AdminReportSummary = {
  period: { from: string; to: string }
  appointments: {
    total: number
    pending: number
    confirmed: number
    completed: number
    cancelled: number
    no_show: number
    revenue_cents: number
    points_awarded: number
  }
  orders: {
    total: number
    pending: number
    ready: number
    delivered: number
    cancelled: number
    revenue_cents: number
    delivered_revenue_cents: number
    /** Pedidos listos para retirar, todavía sin cobrar. */
    to_collect_cents?: number
  }
  inventory?: { total_products: number; active_products: number; low_stock_count: number; inventory_cost_cents: number; inventory_retail_cents: number; low_stock: Array<{ id: number; name: string; sku: string | null; stock: number; reorder_point: number; cost_cents: number }> }
  totals: { revenue_cents: number; appointments_completed: number; orders_fulfilled: number }
  by_barber: { barber_id: number; barber_name: string; total: number; completed: number; no_show: number; revenue_cents: number }[]
  by_service: { service_id: number; service_name: string; total: number; completed: number; revenue_cents: number }[]
  by_day: { date: string; total: number; completed: number; revenue_cents: number }[]
}

export type AdminAuditLog = {
  id: number
  user: { id: number; name: string; email: string; role: string } | null
  action: string
  entity_type: string | null
  entity_id: number | null
  entity_label: string | null
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  meta: Record<string, unknown> | null
  ip: string | null
  created_at: string | null
}

export type AdminUser = {
  id: number
  name: string
  email: string
  phone: string | null
  role: 'client' | 'barber' | 'receptionist' | 'admin'
  barber_id: number | null
  barber_name: string | null
  permissions: string[]
  overrides?: { permission: string; allowed: boolean }[]
  created_at: string | null
}

export type AdminPermissionsPayload = {
  all: Record<string, string>
  roles: Record<string, string[]>
}

export type AdminNotificationLog = {
  id: number
  type: string
  /** Nombre legible del aviso ("Pedido recibido", "Campaña"…). */
  type_label?: string
  channel: string
  recipient: string | null
  fallback_email: string | null
  subject: string | null
  body: string | null
  status: string
  related_type: string | null
  related_id: number | null
  meta: Record<string, unknown> | null
  sent_at: string | null
  created_at: string | null
  user: { id: number; name: string } | null
}

export type WhatsAppStatus = {
  configured: boolean
  /** not_configured | unreachable | starting | qr_pending | connected | disconnected */
  status: string
  qr: string | null
  me: { number: string | null; name: string | null } | null
  queue: { pending: number; next_send_in: number; sent_last_hour: number; max_per_hour: number; delay_seconds: [number, number] } | null
  error?: string
}

/** Admin › Notificaciones › Mensajes. */
export type MessageTemplate = {
  key: string
  label: string
  group: string
  when: string
  vars: { name: string; description: string }[]
  body: string
  default_body: string
  customized: boolean
  cover: boolean
}

export type MessageTemplateSettings = {
  /** Portada subida desde el panel; null = la de fábrica. */
  cover_image: string | null
  /** Cambia cuando cambia la portada: /notification-cover?v=… */
  cover_version: string
  has_cover: boolean
  max_length: number
  templates: MessageTemplate[]
}

/** Admin › Notificaciones › Reglas. */
export type NotificationRule = {
  key: string
  label: string
  group: string
  /** client = aviso al cliente, staff = al equipo, barber = al barbero del turno. */
  audience: 'client' | 'staff' | 'barber'
  when: string
  enabled: boolean
  /** Solo avisos al equipo: permiso que tiene que tener quien lo recibe. */
  permission: string | null
  permission_label: string | null
  has_template: boolean
  email_only: boolean
  /** Avisos al equipo: a quién (vacío = todos los que tienen el permiso). */
  user_ids?: number[]
  /** Citas: avisar solo lo que hace el cliente, no lo que carga el equipo. */
  only_customers?: boolean
  /** Puntos: cuántos puntos antes de un premio se considera "cerca". */
  near_threshold?: number
  /** Reseñas: hasta cuántas estrellas es una reseña baja. */
  max_rating?: number
}

export type NotificationRuleStaff = {
  id: number
  name: string
  role: string
  channel: 'whatsapp' | 'email' | null
  contact: string | null
  permissions: string[]
}

export type NotificationRuleSettings = {
  rules: NotificationRule[]
  staff: NotificationRuleStaff[]
}

export type AdminInventoryMovement = {
  id: number
  product_id: number
  product_name?: string
  user: { id: number; name: string } | null
  quantity: number
  unit_cost_cents?: number | null
  stock_before: number
  stock_after: number
  type: string
  reason?: string | null
  reference_type: string | null
  reference_id: number | null
  note: string | null
  created_at: string | null
}

export type AdminCoupon = {
  id: number
  code: string
  name: string
  type: 'percent' | 'fixed'
  value: number
  min_total_cents: number
  max_uses: number | null
  used_count: number
  starts_at: string | null
  ends_at: string | null
  is_active: boolean
}

export type CashMethodTotals = { label: string; services_cents: number; tips_cents: number; shop_cents: number; prepaid_sales_cents?: number; total_cents: number }

export type CashBarberRow = {
  barber_id: number
  barber_name: string
  appointments: number
  services_cents: number
  tips_cents: number
  commission_cents: number
  to_pay_cents: number
}

export type CashClosing = {
  id: number
  date: string
  barber_id: number | null
  barber_name: string | null
  expected_cash_cents: number
  counted_cash_cents: number
  difference_cents: number
  notes: string | null
  closed_by: string | null
  created_at: string | null
}

export type CashSummary = {
  date: string
  barber_id: number | null
  methods: Record<CashMethod, CashMethodTotals>
  totals: {
    services_cents: number
    tips_cents: number
    shop_cents: number
    total_cents: number
    expected_cash_cents: number
    prepaid_used_cents?: number
    paid_appointments: number
    unpaid_appointments: number
  }
  barbers: CashBarberRow[]
  unpaid: { id: number; code: string; start_time: string; customer_name: string; barber_name: string | null; service_name: string | null; price_cents: number }[]
  orders: { code: string; customer_name: string; total_cents: number; payment_method: PaymentMethod | null; payment_reference: string | null }[]
  /** Premios entregados con puntos ese día. */
  redemptions?: StaffRedemption[]
  closings: CashClosing[]
}

export type CommissionsReport = {
  from: string
  to: string
  barbers: (CashBarberRow & { current_percent: number; shop_share_cents: number })[]
  totals: { services_cents: number; commission_cents: number; tips_cents: number; to_pay_cents: number; shop_share_cents: number }
}

export type AdminWaitlistEntry = {
  id: number
  date: string
  time_from: string | null
  time_to: string | null
  customer_name: string
  customer_phone: string
  customer_email: string | null
  status: 'waiting' | 'notified' | 'expired' | 'cancelled'
  notified_at: string | null
  created_at: string | null
  service: { id: number; name: string } | null
  barber: { id: number; name: string } | null
}

export type PublicReview = {
  id: number
  name: string
  rating: number
  comment: string | null
  barber: { name: string; slug: string } | null
  service: string | null
  date: string | null
}

export type AdminReview = PublicReview & {
  customer_name: string
  is_published: boolean
  appointment_code: string | null
  submitted_at: string | null
}

export type ReviewInvite = {
  first_name: string
  barber: { name: string; photo_url: string } | null
  service: string | null
  date: string | null
  submitted: boolean
  open: boolean
  rating: number | null
}

export type CustomerPackageInfo = {
  id: number
  code: string
  name: string
  service_name: string | null
  sessions_total: number
  sessions_used: number
  remaining: number
  expires_at: string | null
  usable: boolean
}

export type AdminPackage = {
  id: number
  name: string
  description: string | null
  service_id: number | null
  service_name: string | null
  sessions: number
  price_cents: number
  validity_days: number
  is_active: boolean
}

export type GiftCardInfo = {
  id?: number
  code: string
  balance_cents: number
  initial_cents: number
  recipient_name: string | null
  purchaser_name?: string | null
  message?: string | null
  payment_method?: CashMethod
  expires_at: string | null
  usable: boolean
  created_at?: string | null
}

export type ClientsReport = {
  from: string
  to: string
  clients_in_period: number
  new_clients: number
  returning_clients: number
  avg_return_days: number | null
  retention: { previous_clients: number; returned: number; percent: number | null }
  at_risk: { name: string; phone: string | null; email: string | null; user_id: number | null; last_visit: string; days_since: number; visits: number; usual_every_days: number | null }[]
  at_risk_total: number
  heatmap: Record<string, Record<string, number>>
}

export type CampaignSegment = { type: 'all' | 'inactive' | 'birthday_month' | 'barber'; days?: number; barber_id?: number }

export type AdminCampaign = {
  id: number
  name: string
  segment: CampaignSegment
  message: string
  recipients: number
  created_by: string | null
  created_at: string | null
}

/* Buscador global del admin (GET /api/admin/search). */
export type AdminSearchType = 'clients' | 'appointments' | 'orders' | 'products' | 'services' | 'users'

export type AdminSearchItem = {
  id: number
  title: string
  subtitle: string
  /** Estado (pending, archived…) o código de miembro, según el tipo. */
  badge: string | null
  /** Código de cita o pedido. */
  code?: string
  email?: string
}

export type AdminSearchGroup = {
  type: AdminSearchType
  label: string
  /** Pestaña del admin donde vive el resultado. */
  tab: string
  items: AdminSearchItem[]
  has_more: boolean
}
