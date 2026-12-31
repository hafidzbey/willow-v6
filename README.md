# Willow v6

**Mulai dari obrolan. Lanjutkan jadi pekerjaan.**  
Rebuild total Willow Messenger di atas protokol **[Matrix Specification v1.20](https://spec.matrix.org/v1.20/)** dan ekosistem **[`element-hq`](https://github.com/element-hq)**, dengan tampilan web dari **Willow Messenger (`willow-v2`)** dan referensi aplikasi mobile Kotlin dari **Willow Super-App (`willow-superapps`)**.

## Struktur Direktori

- `docs/PRD.md` — Product Requirements Document (PRD) lengkap, pemetaan API Matrix v1.20, dan roadmap M0–M4.
- `infra/` — Infrastruktur backend Matrix (`element-hq/synapse` + PostgreSQL 16 via Docker Compose).
- `apps/web/` — Frontend Web (React 19 + TypeScript + Vite + Tailwind CSS v4 + `matrix-js-sdk`).
- `apps/android/` — Kode sumber & model Kotlin Jetpack Compose (`com.willow.app`) sebagai basis mobile client.

## Arsip

Semua repositori sebelumnya (`willow`, `willow-superapps`, `willow-v2`) telah diarsipkan ke `/home/antigravity/willow_archive/`.

## Menjalankan Infrastruktur Matrix (Synapse)

```bash
cd infra
# Generate config pertama kali (ganti server_name sesuai kebutuhan)
docker run --rm -v ./synapse:/data \
  -e SYNAPSE_SERVER_NAME=willow.local \
  -e SYNAPSE_REPORT_STATS=no \
  ghcr.io/element-hq/synapse:latest generate

docker compose up -d
```

## Menjalankan Web Frontend

```bash
cd apps/web
npm install
npm run dev
```
