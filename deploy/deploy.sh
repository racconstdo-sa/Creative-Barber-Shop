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

echo "→ Limpiando imágenes viejas..."
docker image prune -f >/dev/null

"${COMPOSE[@]}" ps
echo "✓ Deploy completo."
