# Auditoría técnica — 11/12/2026

Alcance: seguridad del API, integridad de datos y rendimiento, infraestructura/deploy/dependencias, y código del frontend. Revisión de solo lectura. No repite el QA funcional (`revision-qa-2026-12-08.md`) ni las pruebas de uso real (`pruebas-uso-real-2026-12-09.md`).

Lectura rápida: **no hay fallas críticas** (no hay acceso a datos ajenos, inyección ni webhooks sin firma). Los riesgos reales son:

1. Abuso de endpoints públicos, que pone en riesgo el número de WhatsApp del local.
2. Carreras en caja y agenda que pueden descuadrar dinero.
3. Dependencias con CVE.
4. Un deploy sin red de seguridad (sin backup previo, sin rollback, backups solo locales).

Marcado ✔ = verificado leyendo el código durante la consolidación.

---

## Prioridad 1: hacer pronto

| # | Severidad | Hallazgo | Dónde | Arreglo |
|---|---|---|---|---|
| P1 | Alta | **Pedidos anónimos como vía de spam y bloqueo de stock.** `POST /orders` no pide cuenta (20/min por IP). Cada pedido manda un WhatsApp "Pedido recibido" al `customer_phone` que se escriba, con `customer_name` libre dentro del mensaje. También descuenta stock y suma `used_count` al cupón. Los pedidos pendientes **no vencen nunca** (no hay tarea programada) ✔. Riesgo: ban o suplantación del número del local, y tienda "agotada". | `routes/api.php:82`, `OrderController.php:20-141` | Vencer pedidos pendientes a las N h devolviendo stock y cupón. Limitar avisos por teléfono destino. Exigir sesión u OTP para comprar. |
| P2 | Alta | **Doble cobro con tarjeta de regalo o paquete.** `recordPayment` valida `gift_card_id`/`customer_package_id` sobre el turno **sin bloquear y fuera de la transacción** ✔. Un doble clic, o caja y panel a la vez, descuentan la tarjeta dos veces o suman dos sesiones. `paid_cents` tampoco se limita al precio. | `CashService.php:41-51`, `Admin/CashController.php:57` | `Appointment::lockForUpdate()` dentro de la transacción y repetir las validaciones ahí. |
| P3 | Alta | **Reabrir una cita cancelada no revisa disponibilidad** ✔. Si un cliente cancela, otro toma el hueco y el admin reabre la original, quedan dos turnos a la misma hora. | `Admin/AppointmentController.php:198` (`isAvailable` solo se usa al reprogramar, `:154`) | Si pasa de no-reservado a reservado: bloquear al barbero y llamar a `isAvailable(..., $locked->id)`. |
| P4 | Alta | **Dependencias con vulnerabilidades.** Backend: 25 avisos (2 altos en laravel/framework, 1 en symfony/http-kernel). Servicio whatsapp: 21 (15 altos; express 4.21.2 y transitivas). Frontend: react-router 6 con un aviso alto (open redirect/ReDoS). | `composer.lock`, `whatsapp/package.json`, `frontend/package.json` | `composer update laravel/framework symfony/* … -W`; express ^4.22 + `overrides`; react-router-dom en la última 6.x parcheada. Correr los tests. |
| P5 | Alta | **Deploy sin backup previo ni rollback.** `migrate --force` corre al arrancar el contenedor. Si `/up` falla, queda la versión rota y `image prune` borra la anterior. | `deploy/deploy.sh:25,55`, `backend/docker/entrypoint.prod.sh:30` | `app:backup` antes de `up -d`, etiquetar la imagen previa y volver a ella si el healthcheck falla. |
| P6 | Alta | **Backups solo en el mismo VPS** si R2 no está configurado. Perder el disco = perder todo. | `docker-compose.prod.yml:67-72` | Exigir destino externo (R2) en producción y probar `app:restore`. |
| P7 | Alta | **Deslogueo masivo en cada deploy.** Cualquier error de `/me` que no sea de red (502/503/429) borra el token ✔. | `frontend/src/context/AuthContext.tsx:48-51` | Borrar el token solo si `status === 401`. |
| P8 | Alta | **Pantalla en blanco después de un deploy.** No hay ErrorBoundary ni manejo de `vite:preloadError`: una pestaña vieja pide un chunk que ya no existe. | `frontend/src/main.tsx`, `App.tsx:50` | ErrorBoundary + `vite:preloadError → location.reload()`. |

## Prioridad 2: próximo ciclo

**Seguridad**
- **Reservas y lista de espera abusables** con cuentas desechables: el correo no se verifica y `customer_phone` es libre. Permite llenar la agenda, mandar WhatsApp a terceros y saltar el bloqueo por faltas cambiando el teléfono. *Arreglo:* tope de turnos futuros por cuenta y teléfono; correo verificado o seña para reservar. (`AppointmentController.php:33-163`)
- **Vinculación de clientes a cuentas no verificadas.** `clientFor` empareja por correo o teléfono sin exigir verificación. Alguien que se registra con el correo de otra persona recibe sus turnos, sus puntos y su `manage_token`. *Arreglo:* vincular solo con `email_verified_at`. (`User.php:132-152`)
- **`announcement.link_url` acepta `javascript:`** ✔. Lo usa un admin, pero se ejecuta en cada visitante, y el token vive en localStorage. *Arreglo:* validar `url` + `starts_with:http,https,/` en el backend y un `safeHref()` en el frontend. (`SettingsController.php:135`, `Layout.tsx:95`)
- **Falta Content-Security-Policy** en Caddy y nginx. Empezar en modo Report-Only.
- **CI sin bloque `permissions:`.** Fallback a `ssh-keyscan` si falta `VPS_KNOWN_HOSTS` (riesgo de MITM). *Arreglo:* `permissions: {contents: read}` y abortar si falta el secret. (`ci.yml`)

**Integridad de datos**
- **Cobros tardíos caen en cajas ya cerradas.** Los servicios se agrupan por `appointments.date`, no por `paid_at`. (`CashService.php:139,148`)
- **Una seña pagada se puede sobrescribir con "vencida"** si el webhook coincide con la expiración. *Arreglo:* update condicional `where('deposit_status','pending')`. (`DepositService.php:113-120`)
- **Canjes vencidos no devuelven puntos ni stock del premio.** Confirmar si es regla de negocio. (`ExpireRedemptions.php:19`)
- **Puntos de cumpleaños repetibles** si la regla `birthday` está apagada, porque el control depende del `NotificationLog`. (`SendBirthdayGreetings.php:41-48`)
- **Campañas enviadas dentro de la petición.** Con muchos clientes hay timeout y la campaña queda a medias. *Arreglo:* mover a un job con `chunkById`. (`InsightsController.php:78`)
- **Fechas en UTC dentro del admin.** Después de las 18:00 en Guatemala, Equipo › bloqueos propone "mañana" y oculta los de hoy. *Arreglo:* usar `todayISO()`. (`TeamTab.tsx:194,199`, `Account.tsx:888`)
- **Descuento del cupón desactualizado** en el carrito al cambiar cantidades. (`Cart.tsx:44-60`)

**Operación**
- **Sin rotación de logs de Docker:** el disco se puede llenar. *Arreglo:* `max-size: 10m, max-file: 5`.
- **Sin healthchecks ni límite de memoria** en `app`, `web` y `whatsapp`. Chromium puede consumir toda la RAM.
- **Sin seguimiento de errores** (Sentry o Flare) ni monitor externo de `/up`.

## Prioridad 3: mejora continua

**Rendimiento**
- `whereDate('date', …)` anula índices: usar `where`/`whereBetween`.
- Faltan índices en `appointments.status`, `orders(status, paid_at, created_at)`, `redemptions(status, expires_at)` y `notification_logs(status)`.
- `hero.jpg` (577 KB) y `barber-detail.jpg` (391 KB) son el LCP de Home: pasarlas a WebP con `srcset`.

**Robustez**
- `cash_closings` sin índice único (hoy lo protege solo `Cache::lock` sobre archivo).
- Orden de bloqueos inconsistente: riesgo de deadlock en pedidos con varios productos y en el update de citas.
- Se permite reprogramar o cambiar el servicio de turnos ya cobrados.
- Race condition en Reportes al cambiar de rango rápido.
- El polling de la seña no se cancela al desmontar.
- Reportes y Caja usan criterios de ingreso distintos, así que los números no coinciden entre pantallas.

**Seguridad baja**
- `unique:users,email` en el registro revela qué cuentas existen.
- El límite de login es por IP y no por cuenta.
- `GET /appointments/{code}` y `/orders/{code}` solo tienen el límite global.
- La vista pública del turno expone `payment_reference`.
- Con `users.manage`, un recepcionista puede editar permisos de roles.

**Infraestructura**
- Actions fijadas por tag y no por SHA.
- Imágenes base flotantes.
- `npm install` en vez de `npm ci` en whatsapp.
- `ADMIN_PASSWORD` visible en `ps`.
- Deploy con corte breve (no zero-downtime).

**Accesibilidad y SEO**
- Modales sin Escape ni trampa de foco (reseña, walk-in, reprogramar).
- Contraste de `text-*/25-40`.
- `og:*` se setea por JS, así que WhatsApp y Facebook no muestran la vista previa.

**Tests que faltan**
- Checkout (`Cart`): no tiene ningún test.
- Camino feliz de la reserva.
- `ManageAppointment`.
- Acciones de la cuenta (cancelar, reprogramar, canjear).
- `lib/format.ts` (zonas horarias).
- `api.ts request()`.

---

## Lo que está bien

- **Autorización:** todas las rutas admin pasan por `auth:sanctum` + rol + permiso por grupo. El panel del barbero solo ve sus turnos. La cuenta del cliente siempre consulta a través de `$request->user()`, así que no hay IDOR.
- **Pagos:** el webhook de Recurrente tiene firma Svix con `hash_equals`, ventana de 5 min e idempotencia con bloqueo de fila. El monto lo fija el servidor y el precio nunca viene del cliente.
- **Datos:** el dinero se guarda en centavos enteros. Stock, cupones, canjes y reservas públicas usan `lockForUpdate` dentro de transacciones. Hay protección contra puntos dobles.
- **Inyección:** no hay SQL interpolado. No hay `dangerouslySetInnerHTML`, `{!!` ni `eval`.
- **Subidas:** validadas, re-encodeadas y con nombre = hash. Los documentos de compra están en el disco privado.
- **Configuración:** `APP_DEBUG=false`, CORS con lista blanca, proxies de confianza acotados y ningún `.env` versionado.
- **Infraestructura:** MySQL sin puertos publicados, contraseñas obligatorias. Cola y scheduler corren de verdad en producción, con volúmenes persistentes. TLS automático + HSTS; los dotfiles están bloqueados.
- **CI:** el deploy depende de que pasen los tests, y los PRs de forks no ven secrets.
- **Frontend:** el admin se carga aparte (code-split), el 401 se maneja centralizado y el login con Google valida `state` y `nonce`.

## Propuesta de orden de trabajo

1. **Bloque "dinero y agenda"** (P2, P3, seña sobrescrita y cobros en cajas cerradas). Son cambios chicos en backend, con tests.
2. **Bloque "abuso público"** (P1, reservas, `clientFor`). Requiere decisiones de negocio: ¿comprar sin cuenta? ¿cuántos turnos futuros por cliente?
3. **Bloque "deploy seguro"** (P4, P5, P6, P7, P8, logs y permisos de CI).
4. Lo demás, en orden de prioridad.
