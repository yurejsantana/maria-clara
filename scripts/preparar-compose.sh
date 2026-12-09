#!/bin/sh
set -eu

RAIZ=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$RAIZ"

if [ -f .env ] && [ "${1:-}" != "--force" ]; then
  echo "O arquivo .env já existe. Use --force somente se quiser recriá-lo (perde as credenciais atuais)."
  exit 1
fi

if ! command -v openssl >/dev/null 2>&1; then
  echo "openssl não encontrado. Use Git Bash/WSL ou preencha o .env manualmente."
  exit 1
fi

JWT=$(openssl rand -hex 32)
ADMIN_PASSWORD=$(openssl rand -hex 16)
POSTGRES_PASSWORD=$(openssl rand -hex 16)

umask 077
sed \
  -e "s|^AUTH_JWT_SECRET=.*|AUTH_JWT_SECRET=${JWT}|" \
  -e "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=${ADMIN_PASSWORD}|" \
  -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=${POSTGRES_PASSWORD}|" \
  -e "s|^DATABASE_URL=.*|DATABASE_URL=postgres://maria_clara:${POSTGRES_PASSWORD}@localhost:5432/maria_clara_dev|" \
  .env.example > .env
chmod 600 .env

ADMIN_EMAIL=$(sed -n 's/^ADMIN_EMAIL=//p' .env | head -1)
echo "Arquivo .env criado com credenciais aleatórias (permissão 600)."
echo "ADMIN_EMAIL=${ADMIN_EMAIL}"
echo "ADMIN_PASSWORD=${ADMIN_PASSWORD}"
echo "Guarde a senha do administrador em local seguro. Ela não será exibida novamente."
