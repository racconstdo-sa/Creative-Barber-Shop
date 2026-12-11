#!/usr/bin/env bash
# Actualiza la app en el VPS con el código que ya está en esta carpeta.
# Lo ejecuta GitHub Actions después de "git reset --hard <commit>", pero también
# sirve a mano:  git pull && bash deploy/deploy.sh
#
# Usa el .env de la raíz (ver .env.production.example). Para HTTPS con Caddy,
# poné COMPOSE_PROFILES=https en ese .env.
set -euo pipefail

cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  echo "✗ Falta el archivo .env en $(pwd). Copiá .env.production.example a .env y completalo."
  exit 1
fi

COMPOSE=(docker compose -f docker-compose.prod.yml)

echo "→ Commit: $(git rev-parse --short HEAD) · $(git log -1 --pretty=%s)"

echo "→ Construyendo imágenes..."
"${COMPOSE[@]}" build --pull

# Copia de la base antes de que el nuevo contenedor app migre. Solo la base
# (las fotos no cambian con un deploy). Si falla, se avisa pero se sigue: el
# deploy puede ser justo el arreglo que hace falta.
if "${COMPOSE[@]}" ps --status running --services 2>/dev/null | grep -qx app; then
  echo "→ Copia de seguridad de la base antes de migrar..."
  if ! "${COMPOSE[@]}" exec -T --user www-data app php artisan app:backup --no-uploads --no-cloud --no-interaction; then
    echo "⚠  No se pudo hacer la copia previa. Sigo con el deploy."
  fi
fi

echo "→ Levantando servicios (las migraciones corren solas en el contenedor app)..."
"${COMPOSE[@]}" up -d --remove-orphans

# El Caddyfile se monta como archivo suelto: git lo reemplaza por uno nuevo y el
# contenedor sigue viendo el anterior. Si cambió, se reinicia Caddy para que lo tome
# (los certificados viven en un volumen, no se vuelven a pedir).
if "${COMPOSE[@]}" ps --status running --services 2>/dev/null | grep -qx caddy; then
  if ! "${COMPOSE[@]}" exec -T caddy cat /etc/caddy/Caddyfile | cmp -s - deploy/Caddyfile; then
    echo "→ El Caddyfile cambió: reiniciando Caddy..."
    "${COMPOSE[@]}" restart caddy
  fi
fi

echo "→ Esperando que la app responda..."
ok=0
for _ in $(seq 1 60); do
  if "${COMPOSE[@]}" exec -T web wget -q -O /dev/null http://127.0.0.1/up 2>/dev/null; then
    ok=1
    break
  fi
  sleep 3
done

if [ "$ok" != 1 ]; then
  echo "✗ La app no respondió en /up después de 3 minutos. Últimos logs:"
  "${COMPOSE[@]}" ps
  "${COMPOSE[@]}" logs --tail 80 app web
  exit 1
fi

# worker (avisos) y scheduler (recordatorios, copias, vencimientos) no responden
# por HTTP: se comprueba que estén corriendo y que no se reinicien en bucle.
echo "→ Comprobando worker y scheduler..."
sleep 10
for svc in worker scheduler; do
  cid="$("${COMPOSE[@]}" ps -q "$svc")"
  state="$(docker inspect -f '{{.State.Status}} {{.RestartCount}}' "$cid" 2>/dev/null || echo "missing 0")"
  if [ "${state%% *}" != "running" ] || [ "${state##* }" -gt 0 ]; then
    echo "✗ $svc no está sano ($state). Últimos logs:"
    "${COMPOSE[@]}" logs --tail 40 "$svc"
    exit 1
  fi
  "${COMPOSE[@]}" logs --tail 3 "$svc"
done

echo "→ Limpiando imágenes viejas y caché de compilación (más de 7 días)..."
docker image prune -f >/dev/null
docker builder prune -f --filter until=168h >/dev/null 2>&1 || true

"${COMPOSE[@]}" ps
echo "✓ Deploy completo."
