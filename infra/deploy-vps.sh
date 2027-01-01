#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

DOMAIN="${MATRIX_SERVER_NAME:-matrix.willowchat.biz.id}"

if [ ! -f "./synapse/homeserver.yaml" ]; then
  echo "[1/3] Generating Synapse config & signing key for ${DOMAIN}..."
  docker run --rm -v "$(pwd)/synapse:/data" \
    -e SYNAPSE_SERVER_NAME="${DOMAIN}" \
    -e SYNAPSE_REPORT_STATS=no \
    ghcr.io/element-hq/synapse:latest generate

  docker run --rm -v "$(pwd)/synapse:/data" alpine sh -c "cat > /data/homeserver.yaml <<'EOF'
server_name: \"${DOMAIN}\"
pid_file: /data/homeserver.pid
listeners:
  - port: 8008
    tls: false
    type: http
    x_forwarded: true
    bind_addresses: ['0.0.0.0']
    resources:
      - names: [client, federation]
        compress: false
database:
  name: psycopg2
  args:
    user: synapse
    password: ${POSTGRES_PASSWORD:-willow_synapse_prod_password}
    database: synapse
    host: postgres
    cp_min: 5
    cp_max: 10
enable_registration: true
enable_registration_without_verification: true
report_stats: false
signing_key_path: \"/data/${DOMAIN}.signing.key\"
media_store_path: \"/data/media_store\"
login_via_existing_session:
  enabled: true
  require_ui_auth: false
  token_timeout: 5m
experimental_features:
  msc3266_enabled: true
  msc4140_enabled: true
EOF
chown -R 991:991 /data"
else
  echo "[1/3] Synapse homeserver.yaml sudah ada, melewati generate."
fi

echo "[2/3] Building & starting Postgres, Synapse, Willow Web, and Caddy HTTPS..."
docker compose up -d --build

echo "[3/3] Selesai! Cek status container:"
docker compose ps
