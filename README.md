
---

## Stack

| Capa | Tecnología |
| --- | --- |
| Backend | Laravel 12 · PHP 8.3 · Sanctum (tokens) |
| Frontend | React 18 · TypeScript · Vite 6 · React Router |
| Estilos | Tailwind CSS 3 · Heroicons · QRCode.react |
| Base de datos | MySQL 8.4 |
| Infra | Docker Compose (desarrollo: `artisan serve` + Vite; ejemplo prod: Nginx estático para el frontend) |

## Arranque rápido (desarrollo)

```bash
git clone <repo> creative-barber-shop && cd creative-barber-shop
docker compose up --build -d
```

Opcional: copiá `.env.example` a `.env` en la raíz para personalizar puertos, URLs y flags de Docker.

| Servicio | URL por defecto |
| --- | --- |
| Sitio | http://localhost:5175 |
| API | http://localhost:8010/api |
| MySQL | `localhost:3309` (usuario `casanueve` / `secret`) |

Comportamiento del contenedor API (`backend/docker/entrypoint.sh`):
- crea `.env` y `APP_KEY` si faltan, ejecuta `composer install` si falta `vendor/`,
- espera a MySQL, ejecuta `php artisan migrate --force` en cada arranque,
- ejecuta `storage:link` para exponer uploads (`/storage/...`),
- carga datos iniciales **solo** si la base está vacía o si `SEED_ON_BOOT=true`,
- inicia `php artisan schedule:work`, un worker `php artisan queue:work` (si `QUEUE_CONNECTION` no es `sync`) y levanta `php artisan serve`.

> Los puertos/URLs por defecto se pueden cambiar con variables en `.env` (raíz) o en
> `docker-compose.yml` (`DB_PORT`, `API_PORT`, `WEB_PORT`, `APP_URL`, `FRONTEND_URL`, `VITE_API_URL`, etc.).
> Para Google login, definí `GOOGLE_CLIENT_ID` y `VITE_GOOGLE_CLIENT_ID` (mismo OAuth Client ID de Google).

### Primer arranque: crear el admin

Una base nueva arranca **vacía**: sin barberos, servicios, productos ni cuentas. Creá tu cuenta de
administración y cargá todo desde `/admin`:

```bash
docker compose exec api php artisan app:create-admin
```

(O definí `ADMIN_EMAIL` / `ADMIN_PASSWORD` en `.env` para que se cree sola al arrancar.)

### Datos de demostración (opcional)

Para probar con barberos, servicios, productos y cuentas de ejemplo, sembrá con `SEED_DEMO=true`:

```bash
docker compose exec -e SEED_DEMO=true api php artisan db:seed --force
```

Las cuentas de demo y su contraseña están en `backend/database/seeders/UserSeeder.php`. **Nunca** uses
`SEED_DEMO=true` en producción: esas contraseñas son públicas.

Para probar el flujo completo (con datos de demo):
1. Entrá como cliente → **Mi cuenta → Mi QR**.
2. Entrá a **/panel** con un barbero/admin.
3. Validá el código del turno (`CN-XXXXXX`) para marcarlo completado y acreditar puntos.
4. Volvé a la cuenta → **Canjes** → canjeá un premio y validá el código `CN-R-XXXXX` en el panel.

Para volver todo al estado inicial de demo (destructivo, borra datos):

```bash
docker compose exec api php artisan migrate:fresh --seed
```

---

## Probar desde el celular (https en la red local)

La cámara del escáner QR solo funciona en `https`. Para probar con celulares en el mismo Wi-Fi:

```bash
IP=192.168.0.10   # cambiala por la IP de tu compu en la red (ip addr / ipconfig)
cd frontend && mkdir -p .certs && openssl req -x509 -newkey rsa:2048 -nodes -days 365 \
  -keyout .certs/dev.key -out .certs/dev.crt -subj "/CN=Creative Barber Shop (desarrollo)" \
  -addext "subjectAltName=DNS:$IP.nip.io,IP:$IP,DNS:localhost,IP:127.0.0.1" && cd ..
```

En el `.env` de la raíz y en `backend/.env`: `APP_URL=https://$IP.nip.io:5175` y `FRONTEND_URL=https://$IP.nip.io:5175`
(`$IP.nip.io` es un nombre público que apunta a tu IP local: WhatsApp convierte en enlace los dominios, no una IP);
en el `.env` de la raíz además `VITE_API_URL=/api` (Vite reenvía `/api` y `/storage` a Laravel).
Después `docker compose up -d && docker restart cbs-api cbs-web` y abrí `https://$IP.nip.io:5175` en el celular.
El certificado es propio, así que el navegador avisa la primera vez: *Avanzado → Continuar*.
`frontend/.certs` y los `.env` no se suben al repo.

## Funcionalidades

### Sitio público
- Home con hero, manifiesto, carta destacada, archivo fotográfico, equipo, merch, ubicación/horarios y CTAs.
- `/servicios`, `/galeria` (lightbox), `/equipo`, `/tienda` (filtros y carrito persistente), `/carrito`,
  `/contacto`, páginas legales y 404.

### Reservas
- Flujo: servicio → barbero → fecha/hora → datos.
- Calendario y slots calculados en servidor según horario, duración y disponibilidad.
- Validación de colisión en transacción con bloqueo (`lockForUpdate`).
- Reservar en línea pide cuenta (entrar o registrarse en el último paso, sin perder el horario elegido): el turno queda a nombre del cliente y el QR del check-in le suma los puntos. Sin sesión, `POST /api/appointments` responde 401 `login_required`.
- Confirmación con código `CN-XXXXXX` y QR; políticas configurables (cancelación/reprogramación, lead time, slot).

### Puntos y QR
- Puntos configurables por quetzal en servicios (acreditados al validar el turno en panel).
- Solo clientes con cuenta acumulan puntos.
- Canjes con código `CN-R-XXXXX`, vencimiento y validación de uso único.
- Saldo, historial y canjes visibles en **Mi cuenta**.

### Panel del barbero / admin
- Agenda por día, resumen de turnos/completados/caja.
- Validación de turnos por código/QR (manual o cámara) y aplicación de canjes.
- Administración de contenido y configuración en `/admin` (rol `admin`).

### Administración (`/admin`)
- **Configuración:** marca/contacto, horarios, puntos por quetzal, paleta (presets + colores personalizados).
- **Servicios, Equipo, Galería, Tienda:** alta/edición/visibilidad/orden/archivo según corresponda.
- **Premios y Pedidos:** gestión desde el panel/admin según flujos implementados.
- Imágenes subidas a `backend/storage/app/public/uploads` y servidas vía `/storage/...`.

---

## Estructura

```
creative-barber-shop/
├── backend/                 # Laravel 12 (API)
│   ├── app/Http/Controllers # Público, auth, cuenta, panel, admin
│   ├── app/Models           # Service, Barber, Appointment, Product, Order, Reward, Setting, GalleryItem...
│   ├── app/Services         # SlotService, LoyaltyService
│   ├── database/            # migrations, seeders
│   ├── routes/api.php
│   └── docker/entrypoint.sh
├── frontend/                # React + Vite
│   ├── src/{components,context,data,lib,pages}
│   ├── public/{media,fonts}
│   ├── Dockerfile           # dev (Vite)
│   ├── Dockerfile.prod      # build estático + Nginx
│   └── nginx.conf           # SPA fallback
├── docker-compose.yml       # desarrollo
├── docker-compose.prod.yml  # ejemplo/override de producción
├── .env.example
└── Makefile
```

## API (resumen)

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/api/settings` | Configuración pública y políticas |
| GET | `/api/services` · `/api/barbers` · `/api/gallery` | Catálogo público |
| GET | `/api/barbers/{slug}/availability` · `/calendar` | Disponibilidad |
| POST | `/api/appointments` | Crear turno |
| GET | `/api/appointments/{code}` | Consultar turno (público, sin PII) |
| POST | `/api/orders` | Crear pedido |
| GET | `/api/orders/{code}` | Consultar/recibo de pedido |
| POST | `/api/auth/register` · `/login` · `GET /api/auth/me` | Autenticación (Sanctum) |
| POST | `/api/auth/forgot-password` · `/reset-password` | Recuperar contraseña (enlace a `/restablecer`) |
| POST | `/api/coupons/validate` | Validar cupón en el carrito |
| GET | `/api/account` | Cuenta, saldo, turnos, pedidos, movimientos, canjes |
| POST | `/api/account/redeem` | Canjear premio |
| DELETE/PATCH | `/api/account/appointments/{code}`* | Cancelar/reprogramar (según política) |
| DELETE | `/api/account/orders/{code}` | Cancelar pedido pendiente propio |
| GET/POST | `/api/barber/agenda` · `/checkin` · `/redeem` | Panel del equipo (permiso `barber.panel`) |
| CRUD | `/api/admin/*` | Configuración y contenido (rol `admin`) |

Autenticación: `Authorization: Bearer <token>`. Rutas sensibles usan rate limiting.

## Comandos útiles

```bash
make up          # levantar
make logs        # logs
make sh-api      # shell backend
make migrate     # migraciones
make seed        # seeders
make fresh       # migrate:fresh --seed (destructivo)
make test        # PHPUnit
```

```bash
docker compose exec api php artisan test
docker compose exec -T web npm run build
```

## Imágenes subidas (espacio en disco)

Las fotos del panel (productos, equipo, galería, portadas, facturas de compras) se guardan optimizadas para no gastar espacio del servidor ni de las copias:

- **En el navegador** se achican antes de subir (lado mayor 1920 px, WebP), así suben rápido con datos móviles.
- **En el servidor** (`ImageOptimizer`, con GD) se vuelven a achicar y se les sacan los metadatos (EXIF con la ubicación GPS, etc.), aunque el navegador no haya podido. Lo que se comparte fuera del sitio (portada de WhatsApp, foto de la vista previa de enlaces) sale en JPEG.
- **Una sola copia por contenido**: el nombre del archivo es el hash de la imagen, así que subir la misma foto dos veces no ocupa el doble.
- **Limpieza semanal** (domingo 04:00): `app:clean-uploads` borra las fotos que ya nadie usa, por ejemplo las que se reemplazaron o las de registros borrados, si tienen más de 48 h.

```bash
docker compose exec api php artisan app:clean-uploads --dry-run   # ver qué se borraría
docker compose exec api php artisan app:optimize-uploads --dry-run # cuánto se ahorra achicando las ya subidas
docker compose exec api php artisan app:optimize-uploads           # achicarlas (mismo nombre y formato: no cambia ninguna URL)
```

Variables opcionales: `UPLOADS_MAX_SIDE` (1920), `UPLOADS_QUALITY` (82), `UPLOADS_MAX_KB` (8192), `UPLOADS_ORPHAN_GRACE_HOURS` (48).

## Configuración y contenido

- **Panel/Admin:** `/admin` (admin) y `/panel` (equipo/admin). La configuración de marca, paleta,
  horarios, puntos, contenido y tienda se administra desde la UI y se persiste en base de datos.
- **Paleta:** se guarda en `settings.value.palette` y se aplica por variables CSS en runtime (sin recompilar).
- **Uploads:** `backend/storage/app/public/uploads`, servidos por `public/storage` (enlace creado por el entrypoint).
- **Seeders/valores base:** `backend/database/seeders/*` y `frontend/src/data/site.ts` para restaurar/demo.

### Inicio de sesión con Google

El login/registro con Google usa Google Identity Services (ID token en el frontend) y verificación en backend.

1. Creá un OAuth Client ID en Google Cloud Console (tipo **Web application**).
2. Agregá los orígenes autorizados del frontend (ej. `http://localhost:5175` y tu dominio de producción).
3. Configurá las mismas credenciales en ambos lados:
   - `GOOGLE_CLIENT_ID=...` (backend)
   - `VITE_GOOGLE_CLIENT_ID=...` (frontend, mismo valor)
4. Reiniciá/reconstruí el frontend si cambiás `VITE_GOOGLE_CLIENT_ID` (Vite lo incrusta en build).

Si no se configura, el formulario normal sigue funcionando y el botón de Google no se muestra.

## Notificaciones, cupones e inventario

- **Notificaciones reales**: cada evento crea un registro en `notification_logs` y se envía al cliente por WhatsApp (si dejó teléfono y el número de la barbería está vinculado) o por correo. El envío corre en la cola (`QUEUE_CONNECTION=database`), fuera de la petición. Correo: ver *Correo con Resend*. WhatsApp: ver *WhatsApp*; sin servicio configurado, el registro queda como `logged` con un enlace `wa.me` para mandarlo a mano.
- **Reintentos**: en Admin > Notificaciones podés enviar pendientes/fallidas o reenviar una notificación individual. El comando `php artisan app:send-appointment-reminders` registra recordatorios de citas del día siguiente y `php artisan app:expire-redemptions` marca como vencidos los canjes pendientes (ambos programados).
- **Cupones/promos**: Admin > Cupones permite crear códigos porcentaje/monto fijo, vigencia, mínimo y límite de usos. El checkout valida y aplica el cupón; al cancelar un pedido elegible, se devuelve el uso.
- **Inventario avanzado**: productos incluyen SKU, proveedor, costo, stock mínimo, margen y valuación. El stock no se edita a mano: Admin > Tienda > Compras registra cada compra (No. de documento, proveedor, fecha, archivo PDF/foto y unidades por producto) y suma al stock; los pedidos lo descuentan y al cancelarlos se devuelve. Cada cambio queda en `inventory_movements`. Admin > Tienda también tiene un interruptor global y estados Disponible / Agotado / Oculto / Archivado. Reportes muestra valuación y alertas de stock bajo.
- **Permisos finos**: roles base en DB (`role_permissions`) con overrides por usuario (permitir/denegar/heredar) desde Admin > Usuarios.

## Producción

`docker-compose.prod.yml` es independiente del de desarrollo y sirve para cualquier servidor con
Docker (VPS de DigitalOcean, Hetzner, Linode, AWS Lightsail…):

| Servicio | Qué hace |
| --- | --- |
| `web` | Nginx: el sitio (build estático) y `/api`, `/storage` hacia Laravel. Un solo dominio, sin CORS. |
| `app` | Laravel en PHP-FPM con OPcache. Migra y cachea la configuración al arrancar. |
| `worker` | Cola de envíos (correo, WhatsApp). |
| `scheduler` | Tareas programadas: recordatorios, cierre de turnos, copias de seguridad. |
| `whatsapp` | Sesión de WhatsApp (QR) y envío espaciado de avisos. |
| `db` | MySQL 8.4, sin puerto publicado. |
| `caddy` | Opcional (`--profile https`): HTTPS automático con Let's Encrypt. |

```bash
cp .env.production.example .env        # completá APP_URL, contraseñas, ADMIN_*, Resend…
# APP_KEY (una sola vez):
docker compose -f docker-compose.prod.yml run --rm --no-deps -e APP_KEY=base64:x app php artisan key:generate --show
docker compose -f docker-compose.prod.yml up -d --build
# Con dominio y HTTPS (DNS apuntando al servidor, puertos 80/443 abiertos, WEB_PORT=127.0.0.1:8080):
docker compose -f docker-compose.prod.yml --profile https up -d --build
```

- Siempre `APP_DEBUG=false` y `SEED_DEMO=false` (el compose los fija).
- El primer admin se crea con `ADMIN_EMAIL`/`ADMIN_PASSWORD` o con
  `docker compose -f docker-compose.prod.yml exec app php artisan app:create-admin`.
- Las fotos y las copias viven en el volumen `storage`; la base, en `db_data`. Copiá las copias de
  seguridad fuera del servidor (ver *Copias de seguridad*).
- Cabeceras de seguridad, gzip, caché de assets y bloqueo de archivos ocultos están en
  `frontend/nginx.prod.conf`; HSTS lo agrega Caddy.
- Para actualizar a mano: `git pull && bash deploy/deploy.sh` (las migraciones corren solas).

### Antes de abrir al público (lista)

En el `.env` del servidor:

| Variable | Qué poner | Por qué |
| --- | --- | --- |
| `APP_URL` | `https://tudominio.com` (el dominio real, con `https` y sin barra final) | Arma los enlaces que reciben los clientes (`/turno/…`, reseñas, pagos). Con un dominio, WhatsApp los muestra como enlace que se toca; con una IP o con `<IP>.nip.io` solo funcionan dentro del Wi-Fi. `FRONTEND_URL` toma el mismo valor solo. |
| `WHATSAPP_TOKEN` | Un secreto largo: `openssl rand -hex 24` | Lo comparten la API y el servicio de WhatsApp. Vacío = WhatsApp apagado. |
| `WHATSAPP_DEFAULT_COUNTRY` | `502` | Código de país para teléfonos de 8 dígitos. |
| Correo (`MAIL_*`, `RESEND_API_KEY`) | Ver *Correo con Resend* | Respaldo cuando WhatsApp no puede mandar un aviso. |

Después del primer despliegue:

1. **Vincular WhatsApp:** Admin → Notificaciones → escanear el QR con el teléfono de la barbería
   (una sola vez; la sesión queda en el volumen `whatsapp_data`).
2. **Probar un aviso:** `docker compose -f docker-compose.prod.yml exec app php artisan app:test-whatsapp 5555XXXX`
   y hacer una reserva de prueba: tiene que llegar con la foto de portada y el enlace del turno tocable.
3. **Google:** si se usa el inicio de sesión con Google, agregar `https://tudominio.com` como
   origen autorizado en la consola de Google (ver *Inicio de sesión con Google*).
4. **Mensajes y portada:** revisar en Admin → Notificaciones → Mensajes los textos de los avisos y
   subir la portada de WhatsApp (ver *WhatsApp › Mensajes y portada*).

Lo de *Probar desde el celular* (certificado propio, `<IP>.nip.io`) es solo para desarrollo: en
producción el certificado lo pone Caddy y no hace falta nada de eso.

### Despliegue automático (GitHub Actions → VPS)

Cada push a `main` corre los tests y, si pasan, entra por SSH al VPS, deja el código en ese commit
exacto y ejecuta `deploy/deploy.sh`. Ese script reconstruye las imágenes, levanta los servicios,
espera a que `/up` responda y, si no responde, muestra los logs y marca el deploy como fallido.
Los datos (`db_data`, `storage`) y el `.env` del servidor no se tocan.

**1. Preparar el VPS (una sola vez)**, con Docker y el plugin compose instalados:

```bash
sudo mkdir -p /opt/creative-barber-shop && sudo chown $USER /opt/creative-barber-shop
git clone https://github.com/racconstdo-sa/Creative-Barber-Shop.git /opt/creative-barber-shop
cd /opt/creative-barber-shop
cp .env.production.example .env && nano .env      # dominio, contraseñas, APP_KEY, ADMIN_*
bash deploy/deploy.sh                              # primer arranque
```

El usuario que usa el deploy tiene que poder correr `docker` sin `sudo`
(`sudo usermod -aG docker $USER` y volver a entrar). Si el repo es privado, cloná por SSH con una
*deploy key* de solo lectura (repo → Settings → Deploy keys).

**2. Clave SSH para GitHub Actions** (en tu máquina, no en el VPS):

```bash
ssh-keygen -t ed25519 -C "github-actions-deploy" -f ./deploy_key -N ""
ssh-copy-id -i ./deploy_key.pub usuario@IP_DEL_VPS
ssh-keyscan -H IP_DEL_VPS          # salida → secret VPS_KNOWN_HOSTS
```

**3. Secrets en GitHub** (repo → Settings → Secrets and variables → Actions):

| Nombre | Tipo | Valor |
| --- | --- | --- |
| `VPS_HOST` | secret | IP o dominio del VPS |
| `VPS_USER` | secret | usuario SSH |
| `VPS_SSH_KEY` | secret | contenido completo de `deploy_key` (la privada) |
| `VPS_KNOWN_HOSTS` | secret | salida de `ssh-keyscan` (recomendado) |
| `VPS_PORT` | secret | opcional, por defecto `22` |
| `VPS_PATH` | variable | opcional, por defecto `/opt/creative-barber-shop` |

Después borrá `deploy_key` y `deploy_key.pub` de tu máquina. Mientras falten los secrets, el job
de deploy se omite con un aviso y el CI sigue en verde. También se puede lanzar un deploy a mano
desde **Actions → CI / Deploy → Run workflow**.

> El build corre en el VPS: con menos de 2 GB de RAM agregá swap
> (`sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile`).

## Desarrollo sin Docker

Backend:

```bash
cd backend
cp .env.example .env
composer install
php artisan key:generate
# configurar DB en .env
php artisan migrate --seed
php artisan serve --port=8010
```

Frontend:

```bash
cd frontend
cp .env.example .env
npm install
npm run dev -- --port 5175
```

## Tests

```bash
docker compose exec api php artisan test     # backend (PHPUnit, SQLite en memoria)
docker compose exec web npm test             # frontend (Vitest + Testing Library)
```

El backend cubre reservas, puntos, canjes, permisos, caja, lista de espera, reseñas, WhatsApp, copias
y configuración (`backend/tests/Feature`). El frontend cubre la configuración del sitio, el carrito,
permisos y el flujo de reserva con lista de espera (`frontend/src/**/*.test.tsx`). El CI corre los dos.

## Licencia

Código de uso privado para el cliente. Revisá `CREDITS.md` y las licencias de dependencias/assets antes de distribución.

### Recuperar contraseña

En **Mi cuenta → ¿Olvidaste tu contraseña?** el cliente pide un enlace por correo. El enlace abre
`/restablecer` en el sitio (`FRONTEND_URL`), vence a los 60 minutos y, al cambiar la contraseña, se
cierran las sesiones abiertas. Con `MAIL_MAILER=log` el correo queda en `backend/storage/logs/laravel.log`.

## CI

`.github/workflows/ci.yml` corre los tests del backend (PHPUnit sobre SQLite en memoria) y el
typecheck + build del frontend en cada push a `main` y en cada pull request. Si pasan y el push
es a `main`, despliega al VPS (ver *Despliegue automático*).

## Verificación de correo

Al crear la cuenta se envía un enlace firmado (vence en 60 minutos) que confirma el correo y
redirige a **Mi cuenta**. Hasta confirmarlo, el cliente puede reservar y sumar puntos, pero **no
canjear**; desde Mi cuenta puede reenviar el enlace. Las cuentas de Google quedan verificadas, y las
cuentas que ya existían antes de esta función se marcaron como verificadas.

## Caja, propinas y comisiones

- **Cobro al validar:** en `/panel`, junto al QR se elige cómo pagó (efectivo, tarjeta, transferencia o
  "después") y la propina. Lo que quede sin cobrar se registra en **Admin → Caja**.
- **Caja del día:** totales por medio de pago (servicios, propinas y pedidos de tienda entregados),
  por barbero, turnos completados sin cobrar y **cierre de caja**: efectivo esperado vs. contado,
  con la diferencia y quién cerró. Permiso `cash.manage` (admin y recepción).
- **Comisiones:** cada barbero tiene un % en **Admin → Equipo**. Se aplica sobre el monto cobrado del
  servicio; la propina es completa para el barbero. El % se guarda en el turno al cobrarlo, así
  cambiarlo después no altera lo ya liquidado. **Admin → Reportes** muestra cuánto pagarle a cada uno
  en el período.
- **Tienda:** al marcar un pedido como entregado se elige el medio de pago y entra en la caja de ese día.

## Lista de espera

Si un día está lleno, en la reserva se puede tocar ese día y **anotarse en la lista de espera**
(con franja horaria opcional y "cualquier barbero"). Cuando un turno se cancela o se mueve, a quienes
esperaban ese día y entran en el horario liberado les llega un aviso con el enlace para reservar
(`/reservar?service=…&barber=…&date=…`). El primero que reserva se queda el lugar. El equipo la ve en
**Admin → Citas**. Las entradas de días pasados vencen solas (`app:expire-waitlist`, 00:20).

## Reseñas

A las `review_request_hours` horas (2 por defecto; Admin → Marca y contacto → Reglas de clientes, `0`
lo apaga) de validar un turno se manda un enlace `/resena/{token}` para calificar de 1 a 5 y comentar
(vale 14 días, una vez por turno; `app:send-review-requests`, cada hora). Las reseñas **no se
publican solas**: en **Admin → Reseñas** se eligen cuáles mostrar. Las publicadas aparecen en el inicio
(sección 07, título editable) y en Equipo con el promedio de cada barbero, mostrando solo nombre e
inicial del apellido.

## WhatsApp

Los avisos salen desde el WhatsApp de la barbería, vinculado como un dispositivo más (como WhatsApp
Web). Lo hace el servicio `whatsapp` (carpeta `whatsapp/`, Node + Baileys, sin navegador), que corre al lado
de la API sin puerto publicado.

1. Levantá todo con `docker compose up -d --build`. Si venías de la versión con whatsapp-web.js, hay que volver a escanear el QR una vez.
2. Entrá a **Admin → Notificaciones**. La tarjeta *WhatsApp* muestra un código QR.
3. En el teléfono: WhatsApp › Dispositivos vinculados › Vincular un dispositivo, y escaneá el código.
4. Al quedar *Conectado*, los avisos empiezan a salir. La sesión se guarda en el volumen
   `whatsapp_data`, así que no hay que escanear de nuevo al reiniciar. Para cambiar de número:
   *Desvincular número* y escanear otra vez.

**Envío espaciado.** El servicio no manda todo de golpe: pone los mensajes en una cola y los manda
de a uno, con "escribiendo…" antes de cada uno, una pausa al azar entre mensajes y un tope por hora
y por día. Así una campaña o muchos recordatorios juntos no hacen que bloqueen el número. Se ajusta
con estas variables:

| Variable | Por defecto | Qué hace |
| --- | --- | --- |
| `WA_MIN_DELAY_SECONDS` / `WA_MAX_DELAY_SECONDS` | 20 / 45 | Pausa al azar entre un mensaje y el siguiente. |
| `WA_MAX_PER_HOUR` | 40 | Máximo de mensajes por hora; el resto espera en la cola. |
| `WA_MAX_PER_DAY` | 250 | Máximo por día. |
| `WA_MAX_QUEUE_HOURS` | 12 | Lo que esperó más que esto sin salir se descarta (un recordatorio viejo ya no sirve). |

La cola se guarda en disco y sobrevive a un reinicio. En Notificaciones cada aviso pasa por
*En cola* → *Enviado* (o *Falló*, con el motivo).

**Canal.** Con el servicio configurado, a quien dejó un teléfono válido se le escribe por WhatsApp, y
el correo queda de respaldo: si el número no tiene WhatsApp o el teléfono de la barbería está sin
sesión, el aviso sale por correo. Sin correo de respaldo queda *Pendiente* con un enlace para
mandarlo a mano, y al volver a vincular el número se reintenta solo lo de las últimas 6 horas.

**Variables.** `WHATSAPP_TOKEN` es el secreto que comparten la API y el servicio (en producción poné uno
largo al azar: `openssl rand -hex 24`). `WHATSAPP_SERVICE_URL` lo define cada docker-compose
(`http://whatsapp:3000`). Los teléfonos se normalizan a formato internacional (8 dígitos → `502…`;
cambialo con `WHATSAPP_DEFAULT_COUNTRY`). Prueba rápida:
`docker compose exec api php artisan app:test-whatsapp 55551234`.

**Mensajes y portada (Admin → Notificaciones → Mensajes).** Cada aviso a clientes (cita reservada,
recordatorio, reseña, cumpleaños, pedidos…) tiene un texto editable con datos entre llaves (`{nombre}`,
`{fecha}`, `{hora}`, `{enlace}`…) y una vista previa estilo WhatsApp. Lo que va entre `[corchetes]` solo se
manda si sus datos existen (`[ con {barbero}]`). Un mensaje vacío o igual al original vuelve al texto de
fábrica. Cada uno puede ir *Con portada*: sale como foto con el texto de pie (por defecto solo *Cita
reservada*). La portada se cambia en la misma pantalla; si no se sube ninguna se usa
`backend/resources/images/whatsapp-portada.jpg` (o `WHATSAPP_COVER_IMAGE`). Si la foto falta, el aviso sale
solo con texto. Las plantillas viven en `App\Services\MessageTemplates` (Setting `notification_templates`);
para un aviso nuevo, agregalo a `CATALOG` y mandalo con `'template' => [clave, datos]` en
`NotificationLogService::log`.

**Al cambiar código de los avisos en desarrollo**, reiniciá la cola para que tome el código nuevo:
`docker exec cbs-api php artisan queue:restart` (en producción `deploy.sh` reconstruye el worker).

## Agenda: horarios, descansos y feriados

- **Horario por día:** en Admin → Equipo, "Horario distinto por día y descansos fijos" permite otro
  horario cada día de la semana y un descanso (p. ej. almuerzo 13:00–14:00). Sin marcarlo, vale el
  horario simple (mismos días y horas).
- **Feriados y cierres:** Admin → Citas → *Feriados y cierres*. Ese día no hay turnos con ningún
  barbero ni lista de espera; los turnos ya reservados no se cancelan solos (avisa cuántos hay).
- **Avisos al barbero:** su cuenta vinculada recibe WhatsApp/correo cuando le reservan, cancelan o
  mueven un turno (no si el cambio lo hizo él). Se apaga desde `/panel`.

## Enlace privado del turno, calendario y repetir

- Cada turno tiene un enlace privado `/turno/{token}` (llega en la confirmación): ver el turno,
  **cancelarlo** según la política de horas, su QR y **agregarlo al calendario** (Google o `.ics` para
  iPhone/Outlook). Cancelar libera el lugar para la lista de espera.
- En Mi cuenta: "Agregar al calendario" en los próximos turnos y **"Repetir"** en el historial
  (abre la reserva con el mismo servicio y barbero).

## Paquetes y tarjetas de regalo

**Admin → Paquetes y regalos** (`cash.manage`; definir paquetes requiere `catalog.manage`):
- **Paquetes:** p. ej. "4 cortes clásicos, Q480, válido 60 días". Se venden a un cliente con cuenta
  (por correo); al cobrar el turno se elige **Paquete** y se descuenta una sesión. La comisión se
  calcula sobre el valor de la sesión (precio / sesiones). El cliente ve sus sesiones en Mi cuenta.
- **Tarjetas de regalo** `CB-G-XXXXXX`: se venden por un monto y se usan como medio de pago hasta
  agotar el saldo. Saldo público en la Tienda (`/api/gift-cards/{código}`).
- La **venta** entra a la caja del día con su medio de pago; cuando se **usan**, el turno no vuelve a
  sumar a la caja (se ve aparte como "con prepagos").

## Seña en línea (Recurrente)

Para bajar las faltas se puede pedir una seña con tarjeta al reservar
([docs de Recurrente](https://docs.recurrente.com)):

1. En app.recurrente.com → Configuración → Desarrolladores y API: copiá la **secret key**
   (`sk_test_…` para pruebas, `sk_live_…` en producción) y creá un **webhook** a
   `https://tudominio.com/api/webhooks/recurrente` con el evento `intent.succeeded`; copiá su
   **signing secret** (`whsec_…`).
2. `.env`: `RECURRENTE_SECRET_KEY`, `RECURRENTE_WEBHOOK_SECRET` (y opcional `RECURRENTE_HOLD_MINUTES`, 30).
3. Admin → Marca y contacto → **Seña en línea**: activala y poné el monto (mínimo Q5).

El turno queda **apartado** ("pendiente") y el cliente paga en el checkout de Recurrente. Se confirma
cuando llega el webhook firmado (Svix) o, al volver a `/turno/…`, consultando el checkout al servidor;
nunca por el solo regreso del navegador. Si no paga en el plazo, `app:expire-deposits` (cada 5 min)
libera el lugar. En el local se cobra el resto; la seña cuenta para la comisión pero no entra al
efectivo (Caja la muestra como "señas en línea"). Las reservas del equipo no piden seña. Las
devoluciones se hacen desde el panel de Recurrente.

## Métricas, campañas y cumpleaños

- **Admin → Reportes → Clientes:** nuevos vs. recurrentes, cada cuánto vuelven, retención contra el
  período anterior, **quiénes dejaron de venir** (con botón de WhatsApp) y un mapa de días/horas más
  pedidos.
- **Admin → Campañas** (`campaigns.manage`, admin por defecto): mensaje a "no vienen hace X días",
  "cumplen años este mes", "clientes de un barbero" o todos. Solo clientes con cuenta que no se dieron
  de baja (Mi cuenta → promociones). `{{first_name}}` se reemplaza por el nombre. Por WhatsApp hace
  falta plantilla aprobada.
- **Cumpleaños:** el cliente la carga en Mi cuenta; `app:send-birthday-greetings` (09:00) lo saluda una
  vez por año y regala los puntos de Reglas de clientes → *Puntos de cumpleaños*.

## Errores, idioma y vista previa al compartir

- **Alertas:** con `ALERT_EMAIL` (y correo configurado), cada error de producción manda un correo, como
  máximo uno cada 15 minutos por error.
- **Idioma:** mensajes de validación en español (`backend/lang/es`).
- **Vista previa en WhatsApp/Facebook/X:** Nginx detecta esos robots y les sirve título, descripción y
  foto de cada página desde la configuración (`/_preview`, interno). Los enlaces privados
  (`/turno`, `/resena`, `/cuenta`) no muestran datos.
- **Códigos:** prefijo configurable (Admin → Marca y contacto, por defecto `CB`).

## Copias de seguridad

Todas las noches a las 03:00 se guarda una copia de la base (`mysqldump` comprimido) y de los archivos
subidos (fotos del panel y comprobantes de compras) en `backend/storage/app/backups/`. Se conservan los
últimos `BACKUP_KEEP_DAYS` días (14).

```bash
docker compose exec api php artisan app:backup            # copia ahora (base + fotos)
docker compose exec api php artisan app:backup --list     # ver las copias
docker compose exec api php artisan app:restore db-casanueve-20261125-030000.sql.gz
```

`app:restore` pide confirmación y, antes de restaurar, guarda una copia de lo que hay en ese momento.
Los archivos se restauran descomprimiendo el `uploads-*.tar.gz` dentro de `backend/storage/app/`.

### Copias en Cloudflare R2

Si se pierde el disco del servidor, se pierden también las copias locales. Con R2 configurado, la
misma tarea de las 03:00 sube la base a un bucket y la ordena así:

| Carpeta en R2 | Qué guarda | Se borra |
| --- | --- | --- |
| `diarios/` | la copia de cada noche | a los 7 días (`BACKUP_CLOUD_DAILY_DAYS`) |
| `semanales/` | una por semana | a los 30 días (`BACKUP_CLOUD_WEEKLY_DAYS`) |
| `mensuales/` | una por mes | a los 32 días (`BACKUP_CLOUD_MONTHLY_DAYS`) |
| `conservadas/` | las que se guardan a mano | nunca: se borran a mano |
| `archivos/` | espejo de fotos y comprobantes | cuando se borran del sitio pasan a `papelera/` |
| `papelera/` | archivos borrados del sitio | a los 32 días |

Para no pasarse del plan gratis (10 GB, 1 millón de escrituras al mes):

- La base se sube **una sola vez** por noche; la semanal y la mensual son copias dentro del bucket.
- Las fotos se suben **una sola vez** cada una (no un `.tar.gz` diario con todas).
- Las fotos se achican en el navegador antes de subirlas (WebP, 1920 px como máximo).
- Lo vencido lo borra la app; nunca borra la copia más nueva de cada nivel, así, si las copias dejan
  de correr, no se queda sin nada. No hace falta configurar reglas de ciclo de vida en R2.
- Si el bucket pasa de `BACKUP_CLOUD_WARN_GB` (8 GB) llega un aviso a `ALERT_EMAIL`; también si falla
  la subida.

**Configurar (una sola vez):**

1. Cloudflare → **R2** → *Create bucket* (por ejemplo `creative-barber-backups`). Privado, sin dominio público.
2. **R2 → Manage API tokens → Create API token**: permiso *Object Read & Write*, aplicado solo a ese
   bucket. Anotá el *Access Key ID*, el *Secret Access Key* y el endpoint
   (`https://<ID de la cuenta>.r2.cloudflarestorage.com`).
3. En el `.env` del servidor:

   ```env
   BACKUP_R2_ENDPOINT=https://<ID de la cuenta>.r2.cloudflarestorage.com
   BACKUP_R2_BUCKET=creative-barber-backups
   BACKUP_R2_ACCESS_KEY_ID=...
   BACKUP_R2_SECRET_ACCESS_KEY=...
   ```

4. `docker compose -f docker-compose.prod.yml up -d` y probar con una copia a mano:

   ```bash
   docker compose -f docker-compose.prod.yml exec app php artisan app:backup
   docker compose -f docker-compose.prod.yml exec app php artisan app:backup-cloud
   ```

**Ver, conservar y borrar** (con `docker compose -f docker-compose.prod.yml exec app` delante):

```bash
php artisan app:backup-cloud                         # lista y espacio usado
php artisan app:backup-cloud list mensuales          # solo un nivel
php artisan app:backup-cloud keep mensuales/db-barbershop-20261201-030000.sql.gz   # no vence
php artisan app:backup-cloud delete conservadas/db-barbershop-20261201-030000.sql.gz
php artisan app:backup-cloud download db-barbershop-20261201-030000.sql.gz
php artisan app:restore semanales/db-barbershop-20261122-030000.sql.gz   # la baja y restaura
```

Si una copia está en varios niveles (la del día 1 queda en diarios, semanales y mensuales), para
`keep` y `delete` hay que poner la ruta completa.

**Servidor nuevo:** con el `.env` de antes, `php artisan app:backup-cloud pull-files` baja fotos y
comprobantes, y `php artisan app:restore <copia>` trae la base desde R2.

## Correo con Resend

El sitio manda correos para verificar la cuenta, recuperar la contraseña y avisar de citas y pedidos.
Se envían con [Resend](https://resend.com) por su API (HTTPS), así funciona aunque el hosting bloquee
los puertos SMTP.

1. Creá la cuenta en resend.com y, en **Domains**, agregá tu dominio y cargá los registros DNS que te
   da (SPF, DKIM). Hasta que el dominio esté verificado, Resend solo deja enviar desde
   `onboarding@resend.dev` y únicamente a tu propio correo.
2. En **API Keys** creá una clave con permiso *Sending access*.
3. En el `.env` de la raíz:

   ```env
   MAIL_MAILER=resend
   RESEND_API_KEY=re_xxxxxxxxxxxx
   MAIL_FROM_ADDRESS=hola@tudominio.com
   MAIL_FROM_NAME="Creative Barber Shop"
   ```

4. Reiniciá la API (`docker compose up -d api`) y probá:

   ```bash
   docker compose exec api php artisan app:test-mail tu@correo.com
   ```

   Si falla, el comando muestra el error que devuelve Resend (clave inválida, dominio sin verificar…).

### Alternativa: Gmail (SMTP)

Sin dominio ni DNS: se usa una cuenta de Gmail con una **contraseña de aplicación** (Cuenta de Google →
Seguridad → Verificación en 2 pasos → Contraseñas de aplicaciones). Límite aproximado: 500 correos por
día. El servidor tiene que poder salir por el puerto 587
(`timeout 5 bash -c '</dev/tcp/smtp.gmail.com/587' && echo abierto`).

```env
MAIL_MAILER=smtp
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USERNAME=cuenta@gmail.com
MAIL_PASSWORD=abcdefghijklmnop     # contraseña de aplicación, sin espacios
MAIL_FROM_ADDRESS=cuenta@gmail.com # la misma cuenta; otro remitente Gmail lo reescribe
MAIL_FROM_NAME="Creative Barber Shop"
```

Se aplica con `docker compose -f docker-compose.prod.yml up -d` y se prueba con `app:test-mail` igual que
arriba. Error `535 Username and Password not accepted` = contraseña normal en vez de la de aplicación.

Los avisos salen por la cola (`QUEUE_CONNECTION=database`); el worker arranca solo con el contenedor.
Los que fallan quedan en **Admin → Notificaciones** para reintentarlos. La API key **nunca** va al
repositorio: solo en el `.env`, que está en `.gitignore`.

## Reglas de clientes (Admin > Configuración)

- **Faltas:** con `no_show_limit` faltas (por defecto 3) en los últimos `no_show_window_days` días
  (180), el cliente ya no puede reservar en línea y se le pide escribir por WhatsApp. Las faltas se
  reconocen por cuenta o por teléfono (últimos 8 dígitos, sin importar el formato). El equipo ve el
  número de faltas en el panel, en Citas y en Clientes. `0` apaga la regla.
- **"Ya te toca":** a los `comeback_days` días (28) del último corte completado se envía un aviso con
  un enlace para reservar con el mismo barbero y servicio. Solo clientes con cuenta, sin turno
  próximo y que no lo apagaron en Mi cuenta; un aviso por corte. Comando:
  `php artisan app:send-comeback-reminders` (programado a las 11:00). `0` lo apaga.

> **Solo cuentan las faltas que marca el equipo.** `app:close-stale-appointments` cierra como
> *no asistió* los turnos de días anteriores que nadie validó, pero con la marca *"cerrada sola"*
> y **no cuentan** para el bloqueo (el barbero pudo olvidarse de escanear el QR). En Admin → Citas
> se ven con esa etiqueta: si el cliente vino, marcala *completada* (se acreditan los puntos); si no
> vino, tocá **Confirmar falta** y ahí sí cuenta.

## App instalable (PWA)

El sitio se puede instalar en el teléfono (`manifest.webmanifest`, íconos en `public/icons/`). En
producción, `public/sw.js` guarda la app y los archivos estáticos; sin conexión, **Mi cuenta**
muestra los últimos datos guardados, incluido el QR del próximo turno. La API nunca se guarda en el
service worker. El service worker solo se registra en el build de producción (no en `npm run dev`).
Si cambiás la lógica de `sw.js`, subí su `VERSION`.
