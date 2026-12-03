#!/bin/sh
set -e

cd /var/www

mkdir -p \
  storage/framework/cache/data \
  storage/framework/sessions \
  storage/framework/views \
  storage/logs \
  storage/app/public \
  public \
  bootstrap/cache

chmod -R 777 storage bootstrap/cache 2>/dev/null || true

if [ ! -f .env ]; then
  cp .env.example .env
fi

chmod 666 .env 2>/dev/null || true

# `artisan serve` no pasa las variables de Docker a las peticiones: relee .env. Copiamos
# las del servicio de WhatsApp para que la API pueda hablar con él.
for var in WHATSAPP_SERVICE_URL WHATSAPP_TOKEN WHATSAPP_DEFAULT_COUNTRY; do
  value=$(printenv "$var" || true)
  [ -n "$value" ] || continue
  if grep -q "^${var}=" .env; then
    sed -i "s|^${var}=.*|${var}=${value}|" .env
  else
    printf '%s=%s\n' "$var" "$value" >> .env
  fi
done

if [ ! -f vendor/autoload.php ]; then
  composer install --no-interaction --prefer-dist
fi

if ! grep -q '^APP_KEY=base64' .env; then
  php artisan key:generate --force --no-interaction
fi

# Fotos subidas desde el panel (storage/app/public → public/storage).
php artisan storage:link --force --no-interaction >/dev/null 2>&1 || true

echo "→ Esperando MySQL..."
until php -r '
  try {
    new PDO(
      "mysql:host=" . getenv("DB_HOST") . ";port=" . getenv("DB_PORT"),
      getenv("DB_USERNAME"),
      getenv("DB_PASSWORD")
    );
  } catch (Throwable $e) {
    exit(1);
  }
'; do
  sleep 2
done
echo "→ MySQL listo."

php artisan config:clear --no-interaction >/dev/null 2>&1 || true
php artisan migrate --force --no-interaction

# Seed solo en primer arranque o si se pide explícitamente. No se re-siembra
# en cada reinicio para no pisar datos/configuración editada desde el panel.
SHOULD_SEED="0"
if [ "${SEED_ON_BOOT}" = "true" ]; then
  SHOULD_SEED="1"
else
  USER_COUNT=$(php artisan tinker --execute='echo \App\Models\User::count();' 2>/dev/null | tr -dc '0-9' || echo 0)
  if [ "${USER_COUNT:-0}" = "0" ]; then
    SHOULD_SEED="1"
  fi
fi

if [ "$SHOULD_SEED" = "1" ]; then
  echo "→ Cargando datos iniciales..."
  php artisan db:seed --force --no-interaction
fi

# Primer admin: si se definieron ADMIN_EMAIL y ADMIN_PASSWORD y todavía no hay
# ningún admin, se crea. Después conviene borrar ADMIN_PASSWORD del entorno.
if [ -n "${ADMIN_EMAIL}" ] && [ -n "${ADMIN_PASSWORD}" ]; then
  php artisan app:create-admin --if-none --no-interaction \
    --email="${ADMIN_EMAIL}" --name="${ADMIN_NAME:-Administración}" --password="${ADMIN_PASSWORD}" || true
fi

ADMIN_COUNT=$(php artisan tinker --execute='echo \App\Models\User::where("role", "admin")->count();' 2>/dev/null | tr -dc '0-9' || echo 0)
if [ "${ADMIN_COUNT:-0}" = "0" ]; then
  echo "⚠  No hay ninguna cuenta de administración. Creala con:"
  echo "   docker compose exec api php artisan app:create-admin"
fi

# Tareas programadas (p. ej. cerrar turnos vencidos) dentro del contenedor.
php artisan schedule:work --no-interaction >/proc/1/fd/1 2>/proc/1/fd/2 &

# Worker de la cola (envío de notificaciones). Se reinicia solo si se cae.
if [ "${QUEUE_CONNECTION:-sync}" != "sync" ]; then
  (
    while true; do
      php artisan queue:work --no-interaction --sleep=3 --tries=1 --max-time=3600 || true
      sleep 2
    done
  ) >/proc/1/fd/1 2>/proc/1/fd/2 &
fi

exec php artisan serve --host=0.0.0.0 --port=8000
