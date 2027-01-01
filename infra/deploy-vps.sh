#!/usr/bin/env bash
set -euo pipefail

# Willow v6 — Unified NestJS + Web + Stream Video VPS Deployment Helper
# Usage: bash infra/deploy-vps.sh

cd "$(dirname "$0")"

if [ ! -f .env ]; then
  echo "ERROR: infra/.env not found. Create it with DATABASE_URL, REDIS_URL, JWT_SECRET, CONTACT_LOOKUP_KEY, PHONE_ENCRYPTION_KEY, STREAM_* vars." >&2
  exit 1
fi

echo "[1/4] Building NestJS API image..."
docker compose --env-file .env -f docker-compose.yml build api

echo "[2/4] Starting Postgres and Redis..."
docker compose --env-file .env -f docker-compose.yml up -d postgres redis

echo "[3/4] Running versioned Prisma migrations..."
docker compose --env-file .env -f docker-compose.yml run --rm api \
  node packages/database/node_modules/prisma/build/index.js migrate deploy \
  --schema packages/database/prisma/schema.prisma

echo "[4/4] Starting api, stream-token, and web (removing retired orphans)..."
docker compose --env-file .env -f docker-compose.yml up -d --build --remove-orphans

echo "Done! Check status with: docker compose --env-file .env -f docker-compose.yml ps"
