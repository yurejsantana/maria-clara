#!/usr/bin/env bash
set -euo pipefail

BANCO="${1:-maria_clara_dev}"
USUARIO="${DB_USER:-maria_clara}"
SENHA="${DB_PASSWORD:-maria_clara}"

if ! command -v psql >/dev/null 2>&1; then
  echo "psql não encontrado. Instale o PostgreSQL 16 ou use docker compose."
  exit 1
fi

if ! sudo -u postgres psql -tAc "select 1 from pg_roles where rolname='${USUARIO}'" | grep -q 1; then
  echo "criando papel ${USUARIO}"
  sudo -u postgres psql -c "create role ${USUARIO} login superuser password '${SENHA}'"
fi

if ! sudo -u postgres psql -tAc "select 1 from pg_database where datname='${BANCO}'" | grep -q 1; then
  echo "criando banco ${BANCO}"
  sudo -u postgres createdb -O "${USUARIO}" "${BANCO}"
fi

PGPASSWORD="${SENHA}" psql -h localhost -U "${USUARIO}" -d "${BANCO}" -f db/local-bootstrap.sql

echo "banco ${BANCO} pronto"
