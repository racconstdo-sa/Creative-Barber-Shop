#!/bin/sh
# Arranque de producción. El mismo contenedor cumple tres roles según CONTAINER_ROLE:
#   app       (por defecto) migra, cachea la configuración y corre PHP-FPM
#   worker    procesa la cola (correos, WhatsApp)
#   scheduler corre las tareas programadas (recordatorios, copias, cierres)
set -e
cd /var/www

ROLE="${CONTAINER_ROLE:-app}"

if [ -z "${APP_KEY}" ]; then
  echo "✗ Falta APP_KEY. Generala con: docker compose -f docker-compose.prod.yml run --rm app php artisan key:generate --show"
  exit 1
fi

mkdir -p storage/app/public storage/framework/cache/data storage/framework/sessions storage/framework/views storage/logs bootstrap/cache
chown -R www-data:www-data storage bootstrap/cache

echo "→ [$ROLE] Esperando la base de datos..."
until php -r 'try { new PDO("mysql:host=".getenv("DB_HOST").";port=".(getenv("DB_PORT") ?: 3306), getenv("DB_USERNAME"), getenv("DB_PASSWORD")); } catch (Throwable $e) { exit(1); }'; do
  sleep 2
done

# Configuración, rutas y vistas cacheadas (más rápido; se rehace en cada arranque).
php artisan config:cache --no-interaction >/dev/null
php artisan route:cache --no-interaction >/dev/null
php artisan view:cache --no-interaction >/dev/null 2>&1 || true

if [ "$ROLE" = "app" ]; then
  php artisan migrate --force --no-interaction
  php artisan storage:link --force --no-interaction >/dev/null 2>&1 || true

  # Primera vez: configuración del sitio (nunca datos de demo en producción).
  if [ "$(php artisan tinker --execute='echo \App\Models\Setting::count();' 2>/dev/null | tr -dc '0-9')" = "0" ]; then
    php artisan db:seed --class='Database\Seeders\SettingsSeeder' --force --no-interaction
  fi

  if [ -n "${ADMIN_EMAIL}" ] && [ -n "${ADMIN_PASSWORD}" ]; then
    php artisan app:create-admin --if-none --no-interaction \
      --email="${ADMIN_EMAIL}" --name="${ADMIN_NAME:-Administración}" --password="${ADMIN_PASSWORD}" || true
  fi
  if [ "$(php artisan tinker --execute='echo \App\Models\User::where("role", "admin")->count();' 2>/dev/null | tr -dc '0-9')" = "0" ]; then
    echo "⚠  No hay ninguna cuenta de administración. Creala con:"
    echo "   docker compose -f docker-compose.prod.yml exec app php artisan app:create-admin"
  fi

  exec "$@"
fi

# worker y scheduler esperan a que el contenedor app termine de migrar la base.
echo "→ [$ROLE] Esperando las migraciones..."
until php artisan migrate --pretend --no-interaction 2>/dev/null | grep -q "Nothing to migrate"; do
  sleep 3
done

if [ "$ROLE" = "worker" ]; then
  exec su -s /bin/sh www-data -c "php artisan queue:work --no-interaction --sleep=3 --tries=3 --backoff=60 --max-time=3600"
fi

if [ "$ROLE" = "scheduler" ]; then
  exec su -s /bin/sh www-data -c "php artisan schedule:work --no-interaction"
fi

echo "✗ CONTAINER_ROLE desconocido: $ROLE"
exit 1
