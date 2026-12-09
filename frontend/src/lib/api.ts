import type {
  AdminSearchGroup,
  PageMeta,
  BarberClientLookup,
  RedemptionFilters,
  RedemptionsPage,
  BarberLookup,
  CheckinAdjust,
  AccountData,
  AdminAppointment,
  AdminAppointmentList,
  AdminAuditLog,
  AdminBarber,
  AdminBarberBlock,
  AdminClient,
  AdminClientDetail,
  AdminCoupon,
  AdminDashboard,
  AdminGalleryItem,
  AdminInventoryMovement,
  AdminPurchase,
  AdminSale,
  PriceAlert,
  AdminNotificationLog,
  NotificationRule,
  NotificationRuleSettings,
  WhatsAppStatus,
  MessageTemplateSettings,
  AdminOrder,
  AdminPermissionsPayload,
  AdminProduct,
  ShopState,
  AdminReportSummary,
  AdminReward,
  AdminService,
  AdminServiceCategory,
  AdminServicePayload,
  AdminReview,
  AdminUser,
  AdminCampaign,
  CampaignSegment,
  ClientsReport,
  AdminWaitlistEntry,
  Agenda,
  Appointment,
  Barber,
  CashClosing,
  CashSummary,
  SalesSummary,
  PurchasesSummary,
  ShopListFilters,
  CommissionsReport,
  PaymentMethod,
  CashMethod,
  CustomerPackageInfo,
  AdminPackage,
  GiftCardInfo,
  GalleryItem,
  Order,
  Product,
  PublicReview,
  ReviewInvite,
  Reward,
  Service,
  ServiceCategory,
  SiteSettings,
  SlotDay,
  User,
} from '../types'
import { compressImage } from './image'

const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:8010/api'
const TOKEN_KEY = 'cn_token'

/** URL absoluta de un recurso de la API (para enlaces directos, p. ej. el .ics). */
export const apiUrl = (path: string) => `${BASE}${path}`

export class ApiError extends Error {
  status: number
  errors: Record<string, string[]>

  constructor(message: string, status = 0, errors: Record<string, string[]> = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.errors = errors
  }

  firstError(): string {
    const first = Object.values(this.errors)[0]
    return first?.[0] ?? this.message
  }
}

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

/** Se emite en `window` cuando la API rechaza la sesión guardada (vencida o cerrada desde otro lado). */
export const SESSION_EXPIRED_EVENT = 'auth:session-expired'

/**
 * Borra la sesión guardada y avisa a la app. Solo avisa una vez aunque lleguen varios 401
 * a la vez (la primera respuesta borra el token; las demás ya no lo encuentran).
 */
function expireSession() {
  if (!tokenStore.get()) return
  tokenStore.clear()
  window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
}

async function request<T>(path: string, options: RequestInit = {}, withAuth = true): Promise<T> {
  const headers = new Headers(options.headers)
  headers.set('Accept', 'application/json')

  if (options.body && !headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }

  const token = tokenStore.get()
  if (withAuth && token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  let response: Response

  try {
    response = await fetch(`${BASE}${path}`, { ...options, headers })
  } catch {
    throw new ApiError('No pudimos conectar con el servidor. Revisá tu conexión.')
  }

  if (response.status === 204) {
    return undefined as T
  }

  const body = await response.json().catch(() => ({}))

  if (!response.ok) {
    if (response.status === 401 && withAuth) {
      expireSession()
    }

    throw new ApiError(
      body.message ?? 'Algo salió mal. Intentá de nuevo.',
      response.status,
      body.errors ?? {},
    )
  }

  return body as T
}

/** Arma el query string omitiendo los valores vacíos. */
function listQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && String(value).trim() !== '') search.set(key, String(value).trim())
  }
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

async function download(path: string, filename: string): Promise<void> {
  const headers = new Headers()
  const token = tokenStore.get()
  if (token) headers.set('Authorization', `Bearer ${token}`)

  let response: Response
  try {
    response = await fetch(`${BASE}${path}`, { headers })
  } catch {
    throw new ApiError('No pudimos conectar con el servidor. Revisá tu conexión.')
  }

  if (!response.ok) {
    if (response.status === 401) expireSession()
    const body = await response.json().catch(() => ({}))
    throw new ApiError(body.message ?? 'No pudimos exportar el reporte.', response.status, body.errors ?? {})
  }

  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

const json = (payload: unknown) => JSON.stringify(payload)

export const api = {
  settings: () =>
    request<{
      data: SiteSettings
      policies: { cancellation_hours: number; same_day_lead_minutes: number; slot_minutes: number; deposit_cents?: number }
    }>('/settings', {}, false),
  gallery: () => request<{ data: GalleryItem[] }>('/gallery', {}, false),
  services: () =>
    request<{ data: Service[]; featured: Service[]; categories: ServiceCategory[] }>('/services', {}, false),
  barbers: () => request<{ data: Barber[] }>('/barbers', {}, false),
  products: () => request<{ data: Product[]; shop_enabled?: boolean }>('/products', {}, false),
  rewards: () => request<{ data: Reward[] }>('/rewards', {}, false),

  availability: (barberSlug: string, serviceId: number, date: string) =>
    request<{ date: string; slots: string[]; is_open: boolean }>(
      `/barbers/${barberSlug}/availability?service_id=${serviceId}&date=${date}`,
      {},
      false,
    ),

  giftCardBalance: (code: string) => request<{ gift_card: GiftCardInfo }>(`/gift-cards/${encodeURIComponent(code.trim())}`, {}, false),
  reviews: () => request<{ data: PublicReview[] }>('/reviews', {}, false),
  reviewInvite: (token: string) => request<{ review: ReviewInvite }>(`/reviews/${token}`, {}, false),
  submitReview: (token: string, payload: { rating: number; comment?: string }) =>
    request<{ message: string }>(`/reviews/${token}`, { method: 'POST', body: json(payload) }, false),

  joinWaitlist: (payload: {
    service_id: number
    barber_id?: number | null
    date: string
    time_from?: string
    time_to?: string
    customer_name: string
    customer_phone: string
    customer_email?: string
  }) => request<{ message: string }>('/waitlist', { method: 'POST', body: json(payload) }),

  calendar: (barberSlug: string, serviceId: number) =>
    request<{ data: SlotDay[] }>(
      `/barbers/${barberSlug}/calendar?service_id=${serviceId}&days=28`,
      {},
      false,
    ),

  createAppointment: (payload: {
    service_id: number
    barber_id: number
    date: string
    start_time: string
    customer_name: string
    customer_phone: string
    customer_email?: string
    notes?: string
  }) =>
    request<{
      message: string
      appointment: Appointment
      points_to_earn: number
      manage_url: string
      manage_token: string
      /** Solo cuando reserva el equipo: cuenta de cliente vinculada (null = sin cuenta, no suma puntos). */
      customer_account?: { name: string; email: string } | null
      deposit?: { amount_cents: number; checkout_url: string; hold_minutes: number }
    }>('/appointments', {
      method: 'POST',
      body: json(payload),
    }),

  manageAppointment: (token: string) =>
    request<{ appointment: Appointment; can_cancel: boolean; cancel_hours: number; deposit_checkout_url: string | null }>(`/appointments/manage/${token}`, {}, false),
  cancelByToken: (token: string) =>
    request<{ message: string; appointment: Appointment }>(`/appointments/manage/${token}`, { method: 'DELETE' }, false),

  appointment: (code: string) =>
    request<{ appointment: Appointment }>(`/appointments/${encodeURIComponent(code)}`, {}, false),

  createOrder: (payload: {
    customer_name: string
    customer_phone: string
    customer_email?: string
    notes?: string
    coupon_code?: string
    items: { product_id: number; quantity: number }[]
  }) =>
    request<{ message: string; order: Order }>('/orders', { method: 'POST', body: json(payload) }),

  validateCoupon: (payload: { code: string; subtotal_cents: number }) =>
    request<{ valid: boolean; coupon?: { code: string; name: string; type: 'percent' | 'fixed'; value: number }; discount_cents: number; total_cents: number; message?: string }>('/coupons/validate', { method: 'POST', body: json(payload) }, false),

  order: (code: string) =>
    request<{ order: Order }>(`/orders/${encodeURIComponent(code)}`, {}, false),

  login: (email: string, password: string) =>
    request<{ user: User; token: string }>(
      '/auth/login',
      { method: 'POST', body: json({ email, password }) },
      false,
    ),

  register: (payload: { name: string; email: string; phone?: string; password: string; password_confirmation: string }) =>
    request<{ user: User; token: string }>('/auth/register', { method: 'POST', body: json(payload) }, false),

  forgotPassword: (email: string) =>
    request<{ message: string }>('/auth/forgot-password', { method: 'POST', body: json({ email }) }, false),

  resetPassword: (payload: { token: string; email: string; password: string; password_confirmation: string }) =>
    request<{ message: string }>('/auth/reset-password', { method: 'POST', body: json(payload) }, false),

  googleAuth: (credential: string) =>
    request<{ user: User; token: string }>('/auth/google', { method: 'POST', body: json({ credential }) }, false),

  me: () => request<{ user: User; balance: number }>('/auth/me'),

  resendVerification: () => request<{ message: string }>('/auth/email/resend', { method: 'POST' }),

  updatePreferences: (payload: { comeback_reminders?: boolean; barber_alerts?: boolean; marketing_opt_out?: boolean; birthday?: string | null }) =>
    request<{ message: string; user: User }>('/account/preferences', { method: 'PATCH', body: json(payload) }),

  logout: () => request<{ message: string }>('/auth/logout', { method: 'POST' }),

  account: () => request<AccountData>('/account'),

  rescheduleAppointment: (
    code: string,
    payload: { service_id: number; barber_id: number; date: string; start_time: string },
  ) =>
    request<{ message: string; appointment: Appointment; points_to_earn: number }>(
      `/account/appointments/${encodeURIComponent(code)}`,
      { method: 'PUT', body: json(payload) },
    ),

  cancelAppointment: (code: string) =>
    request<{ message: string; appointment: Appointment }>(
      `/account/appointments/${encodeURIComponent(code)}`,
      { method: 'DELETE' },
    ),

  cancelOrder: (code: string) =>
    request<{ message: string; order: Order }>(`/account/orders/${encodeURIComponent(code)}`, {
      method: 'DELETE',
    }),

  redeem: (rewardId: number) =>
    request<{ message: string; balance: number; redemption: { code: string } }>('/account/redeem', {
      method: 'POST',
      body: json({ reward_id: rewardId }),
    }),

  agenda: (date?: string) =>
    request<Agenda>(`/barber/agenda${date ? `?date=${date}` : ''}`),

  checkin: (
    code: string,
    payment: { payment_method: PaymentMethod; payment_reference?: string; tip_cents?: number; paid_cents?: number; gift_code?: string },
    adjust?: CheckinAdjust,
  ) =>
    request<{ message: string; points_awarded: number; balance: number | null; appointment: Appointment }>(
      '/barber/checkin',
      { method: 'POST', body: json({ code, ...payment, ...(adjust ?? {}) }) },
    ),

  /** Turno de hoy para revisar (y ajustar el servicio) antes de validarlo. */
  barberLookup: (code: string) =>
    request<BarberLookup>(`/barber/appointments/${encodeURIComponent(code.trim().toUpperCase())}`),

  /** QR de cliente (llega sin cita): datos del cliente y servicios para elegir. */
  barberClient: (memberCode: string) =>
    request<BarberClientLookup>(`/barber/clients/${encodeURIComponent(memberCode.trim().toUpperCase())}`),

  /** Registrar el servicio hecho sin cita: queda completado y suma los puntos. */
  walkIn: (payload: {
    member_code: string
    service_id: number
    extra_service_ids?: number[]
    barber_id?: number
    payment_method: PaymentMethod
    payment_reference?: string
    tip_cents?: number
    gift_code?: string
  }) =>
    request<{ message: string; points_awarded: number; balance: number | null; appointment: Appointment }>('/barber/walk-in', {
      method: 'POST',
      body: json(payload),
    }),

  /** Ya validado hoy: agregar servicios y sumar los puntos de diferencia. */
  barberAddExtras: (code: string, extraServiceIds: number[]) =>
    request<{ message: string; points_added: number; balance: number | null; appointment: Appointment }>(
      `/barber/appointments/${encodeURIComponent(code.trim().toUpperCase())}/extras`,
      { method: 'POST', body: json({ extra_service_ids: extraServiceIds }) },
    ),

  barberRedeem: (code: string) =>
    request<{ message: string }>('/barber/redeem', { method: 'POST', body: json({ code }) }),

  admin: {
    settings: () => request<{ data: SiteSettings }>('/admin/settings'),
    updateSettings: (payload: SiteSettings) =>
      request<{ message: string; data: SiteSettings }>('/admin/settings', {
        method: 'PUT',
        body: json(payload),
      }),

    /** purpose 'share': se ve fuera del sitio (WhatsApp, vista previa de enlaces) y va en JPEG. */
    upload: async (file: File, purpose: 'general' | 'share' = 'general') => {
      const body = new FormData()
      body.append('image', await compressImage(file, { format: purpose === 'share' ? 'jpeg' : 'webp' }))
      body.append('purpose', purpose)
      return request<{ url: string; bytes?: number; original_bytes?: number }>('/admin/uploads', { method: 'POST', body })
    },

    services: () => request<{ data: AdminService[] }>('/admin/services'),
    createService: (payload: AdminServicePayload) =>
      request<{ message: string; data: AdminService }>('/admin/services', {
        method: 'POST',
        body: json(payload),
      }),
    updateService: (id: number, payload: AdminServicePayload) =>
      request<{ message: string; data: AdminService }>(`/admin/services/${id}`, {
        method: 'PUT',
        body: json(payload),
      }),
    deleteService: (id: number) =>
      request<{ message: string }>(`/admin/services/${id}`, { method: 'DELETE' }),

    serviceCategories: () => request<{ data: AdminServiceCategory[] }>('/admin/service-categories'),
    createServiceCategory: (payload: { name: string; description?: string | null; sort?: number; is_active?: boolean }) =>
      request<{ message: string; data: AdminServiceCategory }>('/admin/service-categories', {
        method: 'POST',
        body: json(payload),
      }),
    updateServiceCategory: (id: number, payload: { name: string; description?: string | null; sort?: number; is_active?: boolean }) =>
      request<{ message: string; data: AdminServiceCategory }>(`/admin/service-categories/${id}`, {
        method: 'PUT',
        body: json(payload),
      }),
    deleteServiceCategory: (id: number) =>
      request<{ message: string }>(`/admin/service-categories/${id}`, { method: 'DELETE' }),

    barbers: () => request<{ data: AdminBarber[] }>('/admin/barbers'),
    createBarber: (payload: Partial<AdminBarber>) =>
      request<{ message: string; data: AdminBarber }>('/admin/barbers', {
        method: 'POST',
        body: json(payload),
      }),
    updateBarber: (id: number, payload: Partial<AdminBarber>) =>
      request<{ message: string; data: AdminBarber }>(`/admin/barbers/${id}`, {
        method: 'PUT',
        body: json(payload),
      }),
    deleteBarber: (id: number) =>
      request<{ message: string }>(`/admin/barbers/${id}`, { method: 'DELETE' }),
    barberBlocks: (params?: { barber_id?: number; date?: string; date_from?: string; date_to?: string }) => {
      const search = new URLSearchParams()
      if (params) for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && String(v) !== '') search.set(k, String(v))
      const qs = search.toString()
      return request<{ data: AdminBarberBlock[] }>(`/admin/barber-blocks${qs ? `?${qs}` : ''}`)
    },
    createBarberBlock: (payload: { barber_id: number; date: string; start_time?: string | null; end_time?: string | null; reason?: string | null }) =>
      request<{ message: string; data: AdminBarberBlock }>('/admin/barber-blocks', { method: 'POST', body: json(payload) }),
    deleteBarberBlock: (id: number) =>
      request<{ message: string }>(`/admin/barber-blocks/${id}`, { method: 'DELETE' }),

    products: () => request<{ data: AdminProduct[]; shop: ShopState }>('/admin/products'),
    updateShop: (enabled: boolean) =>
      request<{ message: string; shop: ShopState }>('/admin/shop', { method: 'PUT', body: json({ enabled }) }),
    restoreProduct: (id: number) =>
      request<{ message: string; data: AdminProduct }>(`/admin/products/${id}/restore`, { method: 'POST' }),
    createProduct: (payload: Partial<AdminProduct>) =>
      request<{ message: string; data: AdminProduct }>('/admin/products', {
        method: 'POST',
        body: json(payload),
      }),
    updateProduct: (id: number, payload: Partial<AdminProduct>) =>
      request<{ message: string; data: AdminProduct }>(`/admin/products/${id}`, {
        method: 'PUT',
        body: json(payload),
      }),
    deleteProduct: (id: number) =>
      request<{ message: string }>(`/admin/products/${id}`, { method: 'DELETE' }),

    gallery: () => request<{ data: AdminGalleryItem[] }>('/admin/gallery'),
    createGallery: (payload: Partial<AdminGalleryItem>) =>
      request<{ message: string; data: AdminGalleryItem }>('/admin/gallery', {
        method: 'POST',
        body: json(payload),
      }),
    updateGallery: (id: number, payload: Partial<AdminGalleryItem>) =>
      request<{ message: string; data: AdminGalleryItem }>(`/admin/gallery/${id}`, {
        method: 'PUT',
        body: json(payload),
      }),
    deleteGallery: (id: number) =>
      request<{ message: string }>(`/admin/gallery/${id}`, { method: 'DELETE' }),

    rewards: () => request<{ data: AdminReward[] }>('/admin/rewards'),
    redemptions: (filters: RedemptionFilters = {}) => {
      const params = new URLSearchParams()
      Object.entries(filters).forEach(([key, value]) => {
        if (value !== undefined && value !== null && String(value).trim() !== '') params.set(key, String(value).trim())
      })
      const qs = params.toString()
      return request<RedemptionsPage>(`/admin/redemptions${qs ? `?${qs}` : ''}`)
    },
    createReward: (payload: Partial<AdminReward>) =>
      request<{ message: string; data: AdminReward }>('/admin/rewards', {
        method: 'POST',
        body: json(payload),
      }),
    updateReward: (id: number, payload: Partial<AdminReward>) =>
      request<{ message: string; data: AdminReward }>(`/admin/rewards/${id}`, {
        method: 'PUT',
        body: json(payload),
      }),
    archiveReward: (id: number) =>
      request<{ message: string }>(`/admin/rewards/${id}`, { method: 'DELETE' }),

    orders: (params: { status?: string; q?: string; page?: number; per_page?: number } = {}) =>
      request<{ data: AdminOrder[]; meta: PageMeta; summary: Record<string, number> }>(`/admin/orders${listQuery(params)}`),
    updateOrderStatus: (id: number, status: string, paymentMethod?: CashMethod, paymentReference?: string) =>
      request<{ message: string; order: AdminOrder }>(`/admin/orders/${id}/status`, {
        method: 'PATCH',
        body: json({
          status,
          ...(paymentMethod ? { payment_method: paymentMethod } : {}),
          ...(paymentReference ? { payment_reference: paymentReference } : {}),
        }),
      }),

    dashboard: () => request<AdminDashboard>('/admin/dashboard'),

    reviews: (params: { status?: 'all' | 'published' | 'unpublished'; barber_id?: number; page?: number; per_page?: number } = {}) =>
      request<{
        data: AdminReview[]
        meta: PageMeta
        summary: { all: number; published: number; unpublished: number }
        by_barber: { barber_id: number; barber_name: string; avg_rating: number; total: number }[]
        pending_requests: number
      }>(`/admin/reviews${listQuery(params)}`),
    updateReview: (id: number, isPublished: boolean) =>
      request<{ message: string; review: AdminReview }>(`/admin/reviews/${id}`, { method: 'PATCH', body: json({ is_published: isPublished }) }),

    closures: () => request<{ data: { id: number; date: string; reason: string | null }[] }>('/admin/closures'),
    createClosure: (payload: { date: string; reason?: string }) =>
      request<{ message: string; booked_appointments: number }>('/admin/closures', { method: 'POST', body: json(payload) }),
    deleteClosure: (id: number) => request<{ message: string }>(`/admin/closures/${id}`, { method: 'DELETE' }),

    waitlist: (params?: { date?: string; status?: string }) => {
      const q = new URLSearchParams()
      if (params?.date) q.set('date', params.date)
      if (params?.status) q.set('status', params.status)
      const qs = q.toString()
      return request<{ data: AdminWaitlistEntry[] }>(`/admin/waitlist${qs ? `?${qs}` : ''}`)
    },
    removeWaitlist: (id: number) => request<{ message: string }>(`/admin/waitlist/${id}`, { method: 'DELETE' }),

    cash: (params: { date: string; barber_id?: number }) =>
      request<CashSummary>(`/admin/cash?date=${params.date}${params.barber_id ? `&barber_id=${params.barber_id}` : ''}`),
    closeCash: (payload: { date: string; counted_cash_cents: number; barber_id?: number | null; notes?: string }) =>
      request<{ message: string; closing: CashClosing }>('/admin/cash/close', { method: 'POST', body: json(payload) }),
    payAppointment: (id: number, payload: { payment_method: PaymentMethod; payment_reference?: string; paid_cents?: number; tip_cents?: number; gift_code?: string }) =>
      request<{ message: string; appointment: { id: number; payment_method: PaymentMethod; paid_cents: number; tip_cents: number; paid_at: string } }>(
        `/admin/appointments/${id}/payment`,
        { method: 'PUT', body: json(payload) },
      ),
    packages: () => request<{ data: AdminPackage[] }>('/admin/packages'),
    packagesForSale: () => request<{ data: AdminPackage[] }>('/admin/packages/for-sale'),
    savePackage: (payload: Omit<AdminPackage, 'id' | 'service_name'>, id?: number) =>
      request<{ message: string; data: AdminPackage }>(id ? `/admin/packages/${id}` : '/admin/packages', { method: id ? 'PUT' : 'POST', body: json(payload) }),
    customerPackages: (userId?: number) =>
      request<{ data: (CustomerPackageInfo & { client: { id: number; name: string; email: string } | null; price_paid_cents: number; created_at: string | null })[] }>(
        `/admin/customer-packages${userId ? `?user_id=${userId}` : ''}`,
      ),
    sellPackage: (payload: { package_id: number; client_email: string; payment_method: CashMethod }) =>
      request<{ message: string; data: CustomerPackageInfo }>('/admin/customer-packages', { method: 'POST', body: json(payload) }),
    giftCards: () => request<{ data: GiftCardInfo[] }>('/admin/gift-cards'),
    sellGiftCard: (payload: { amount_cents: number; purchaser_name?: string; recipient_name?: string; message?: string; validity_days?: number; payment_method: CashMethod }) =>
      request<{ message: string; data: GiftCardInfo }>('/admin/gift-cards', { method: 'POST', body: json(payload) }),

    clientsReport: (from: string, to: string) => request<ClientsReport>(`/admin/reports/clients?from=${from}&to=${to}`),
    campaigns: () => request<{ data: AdminCampaign[] }>('/admin/campaigns'),
    previewCampaign: (segment: CampaignSegment) =>
      request<{ count: number; sample: { name: string; email: string }[] }>('/admin/campaigns/preview', { method: 'POST', body: json({ segment }) }),
    sendCampaign: (payload: { name: string; message: string; segment: CampaignSegment }) =>
      request<{ message: string; data: AdminCampaign }>('/admin/campaigns', { method: 'POST', body: json(payload) }),

    commissions: (from: string, to: string) => request<CommissionsReport>(`/admin/reports/commissions?from=${from}&to=${to}`),

    appointments: (params?: {
      date?: string
      date_from?: string
      date_to?: string
      status?: string
      barber_id?: number
      service_id?: number
      q?: string
      page?: number
      per_page?: number
    }) => {
      const search = new URLSearchParams()
      if (params) {
        for (const [key, value] of Object.entries(params)) {
          if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
        }
      }
      const qs = search.toString()
      return request<AdminAppointmentList>(`/admin/appointments${qs ? `?${qs}` : ''}`)
    },
    appointment: (id: number) =>
      request<{ appointment: AdminAppointment }>(`/admin/appointments/${id}`),
    updateAppointment: (id: number, payload: {
      status?: string
      notes?: string | null
      service_id?: number
      barber_id?: number
      date?: string
      start_time?: string
    }) =>
      request<{ message: string; appointment: AdminAppointment; points_awarded: number; awarded_now?: number }>(
        `/admin/appointments/${id}`,
        { method: 'PUT', body: json(payload) },
      ),

    clients: (params?: { q?: string; role?: string; page?: number; per_page?: number }) => {
      const search = new URLSearchParams()
      if (params) {
        for (const [key, value] of Object.entries(params)) {
          if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
        }
      }
      const qs = search.toString()
      return request<{ data: AdminClient[]; meta: { current_page: number; last_page: number; per_page: number; total: number } }>(
        `/admin/clients${qs ? `?${qs}` : ''}`,
      )
    },
    client: (id: number) => request<AdminClientDetail>(`/admin/clients/${id}`),

    exportAppointments: (params?: { date_from?: string; date_to?: string; status?: string; barber_id?: number }) => {
      const search = new URLSearchParams()
      if (params) for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && String(v) !== '') search.set(k, String(v))
      const qs = search.toString()
      return download(`/admin/reports/appointments${qs ? `?${qs}` : ''}`, 'citas.csv')
    },
    exportOrders: (params?: { date_from?: string; date_to?: string; status?: string }) => {
      const search = new URLSearchParams()
      if (params) for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && String(v) !== '') search.set(k, String(v))
      const qs = search.toString()
      return download(`/admin/reports/orders${qs ? `?${qs}` : ''}`, 'pedidos.csv')
    },
    reportSummary: (params?: { date_from?: string; date_to?: string }) => {
      const search = new URLSearchParams()
      if (params) for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && String(v) !== '') search.set(k, String(v))
      const qs = search.toString()
      return request<AdminReportSummary>(`/admin/reports/summary${qs ? `?${qs}` : ''}`)
    },
    auditLogs: (params?: { q?: string; action?: string; entity_type?: string; user_id?: number; date_from?: string; date_to?: string; page?: number; per_page?: number }) => {
      const search = new URLSearchParams()
      if (params) for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && String(v) !== '') search.set(k, String(v))
      const qs = search.toString()
      return request<{ data: AdminAuditLog[]; meta: { current_page: number; last_page: number; per_page: number; total: number } }>(`/admin/audit-logs${qs ? `?${qs}` : ''}`)
    },
    search: (q: string, signal?: AbortSignal) =>
      request<{ query: string; groups: AdminSearchGroup[] }>(`/admin/search?q=${encodeURIComponent(q)}`, { signal }),
    users: (params: { q?: string; role?: string; page?: number; per_page?: number } = {}) =>
      request<{ data: AdminUser[]; meta: PageMeta; summary: Record<string, number> }>(`/admin/users${listQuery(params)}`),
    updateUser: (id: number, payload: { role: string }) => request<{ message: string; user: AdminUser }>(`/admin/users/${id}`, { method: 'PUT', body: json(payload) }),
    updateUserBarber: (id: number, barberId: number | null) =>
      request<{ message: string; user: AdminUser }>(`/admin/users/${id}/barber`, { method: 'PUT', body: json({ barber_id: barberId }) }),
    permissions: () => request<AdminPermissionsPayload>('/admin/permissions'),
    updateRolePermissions: (payload: { role: string; permissions: string[] }) => request<{ message: string }>('/admin/permissions/roles', { method: 'PUT', body: json(payload) }),
    updateUserOverrides: (id: number, overrides: { permission: string; allowed: boolean }[]) => request<{ message: string; user: AdminUser }>(`/admin/users/${id}/overrides`, { method: 'PUT', body: json({ overrides }) }),
    notificationLogs: (params: { q?: string; type?: string; status?: string; page?: number; per_page?: number } = {}) =>
      request<{ data: AdminNotificationLog[]; meta: PageMeta; summary: Record<string, number> }>(`/admin/notification-logs${listQuery(params)}`),
    sendNotification: (id: number) => request<{ message: string; data: AdminNotificationLog }>(`/admin/notification-logs/${id}/send`, { method: 'POST' }),
    whatsappStatus: () => request<{ data: WhatsAppStatus }>('/admin/whatsapp'),
    whatsappLogout: () => request<{ message: string; data: WhatsAppStatus }>('/admin/whatsapp/logout', { method: 'POST' }),
    messageTemplates: () => request<{ data: MessageTemplateSettings }>('/admin/notification-templates'),
    saveMessageTemplates: (payload: { cover_image: string | null; templates: Record<string, { body: string; cover: boolean }> }) =>
      request<{ message: string; data: MessageTemplateSettings }>('/admin/notification-templates', { method: 'PUT', body: json(payload) }),
    notificationRules: () => request<{ data: NotificationRuleSettings }>('/admin/notification-rules'),
    saveNotificationRules: (rules: Record<string, Partial<NotificationRule>>) =>
      request<{ message: string; data: NotificationRuleSettings }>('/admin/notification-rules', { method: 'PUT', body: json({ rules }) }),
    sendPendingNotifications: (limit = 25) => request<{ message: string; processed: number; sent: number; failed: number }>('/admin/notification-logs/send-pending', { method: 'POST', body: json({ limit }) }),
    inventoryMovements: (params?: { product_id?: number; page?: number; per_page?: number }) => {
      const search = new URLSearchParams()
      if (params) for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && String(v) !== '') search.set(k, String(v))
      const qs = search.toString()
      return request<{ data: AdminInventoryMovement[]; meta: { current_page: number; last_page: number; per_page: number; total: number } }>(`/admin/inventory-movements${qs ? `?${qs}` : ''}`)
    },
    purchases: (params: ShopListFilters & { page?: number; per_page?: number } = {}) =>
      request<{ data: AdminPurchase[]; meta: { current_page: number; last_page: number; total: number }; summary: PurchasesSummary }>(
        `/admin/purchases${listQuery(params)}`,
      ),
    sales: (params: ShopListFilters & { page?: number; per_page?: number } = {}) =>
      request<{ data: AdminSale[]; meta: { current_page: number; last_page: number; total: number }; summary: SalesSummary }>(
        `/admin/sales${listQuery(params)}`,
      ),
    /** Compra con documento opcional (multipart). */
    createPurchase: (payload: {
      document_number: string
      supplier?: string
      purchased_at: string
      note?: string
      document?: File | null
      items: { product_id: number; quantity: number; unit_cost_cents?: number }[]
    }) => (async () => {
      const body = new FormData()
      body.append('document_number', payload.document_number)
      body.append('purchased_at', payload.purchased_at)
      if (payload.supplier) body.append('supplier', payload.supplier)
      if (payload.note) body.append('note', payload.note)
      // Fotos de facturas: más resolución para que se lea la letra chica. Los PDF van tal cual.
      if (payload.document) body.append('document', await compressImage(payload.document, { maxSide: 2600 }))
      payload.items.forEach((item, index) => {
        body.append(`items[${index}][product_id]`, String(item.product_id))
        body.append(`items[${index}][quantity]`, String(item.quantity))
        if (item.unit_cost_cents !== undefined) body.append(`items[${index}][unit_cost_cents]`, String(item.unit_cost_cents))
      })
      return request<{ message: string; data: AdminPurchase; price_alerts: PriceAlert[] }>('/admin/purchases', { method: 'POST', body })
    })(),
    purchaseDocument: (purchase: { id: number; document_name: string | null }) =>
      download(`/admin/purchases/${purchase.id}/document`, purchase.document_name || `compra-${purchase.id}`),
    coupons: () => request<{ data: AdminCoupon[] }>('/admin/coupons'),
    createCoupon: (payload: Partial<AdminCoupon> & { code: string; name: string; type: string; value: number }) =>
      request<{ message: string; data: AdminCoupon }>('/admin/coupons', { method: 'POST', body: json(payload) }),
    updateCoupon: (id: number, payload: Partial<AdminCoupon>) =>
      request<{ message: string; data: AdminCoupon }>(`/admin/coupons/${id}`, { method: 'PUT', body: json(payload) }),
    deleteCoupon: (id: number) => request<{ message: string }>(`/admin/coupons/${id}`, { method: 'DELETE' }),
  },
}
