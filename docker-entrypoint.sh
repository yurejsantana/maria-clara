#!/bin/sh
set -e

if [ "${SKIP_SETUP:-false}" = "true" ]; then
  echo "setup de banco ignorado neste serviço (SKIP_SETUP=true)"
  exec "$@"
fi

echo "aplicando migrations..."
node apps/api/dist/cli/migrate.js

echo "carregando seed..."
node apps/api/dist/cli/seed.js

echo "garantindo administrador..."
node apps/api/dist/cli/admin.js

exec "$@"
