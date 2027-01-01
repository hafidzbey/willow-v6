# Willow API — production image
#
# Multi-stage build. Build context is the REPOSITORY ROOT (the pnpm/turbo workspace),
# not apps/api:
#
#   docker build -f apps/api/Dockerfile -t willow-api .
#
# Runtime keeps the full installed workspace: for the alpha this trades image size for
# correctness — the Prisma CLI stays available for one-off `migrate deploy` jobs, and the
# generated client is exactly the one built against the checked-in schema. Slimming via
# `pnpm deploy` is deferred until the first size-driven reason exists.

# ── Stage 1: build ─────────────────────────────────────────────
FROM node:20.20.2-slim AS build
WORKDIR /app

# openssl has to be installed here, before any dependency is fetched — not only in the runtime
# stage. Prisma chooses its engine by detecting the libssl version, and with no openssl present
# it says so and falls back:
#
#   prisma:warn Prisma failed to detect the libssl/openssl version to use ... Defaulting to
#   "openssl-1.1.x"
#
# The runtime stage installs openssl, so it detects 3.0.x. Both halves of that mismatch are
# failures, and neither is visible at build time:
#   - the generated client asks for the 1.1.x query engine, and nothing in a bookworm image can
#     load it, so the API crashes on boot;
#   - `migrate deploy` finds no 3.0.x schema engine, tries to download one at release time, and
#     cannot write to the engine directory, so the release fails.
# Installing openssl in both stages makes them agree. ca-certificates is here for the same reason
# it is in the runtime stage: the engine download is HTTPS.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# pnpm via corepack, pinned to the workspace version (.tool-versions / packageManager).
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate

# Workspace manifests first, so dependency install caches as a layer.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages/config/package.json packages/config/package.json
COPY packages/types/package.json packages/types/package.json
COPY packages/database/package.json packages/database/package.json

RUN pnpm install --frozen-lockfile

# Sources for everything the API depends on, then build the graph in order.
COPY apps/api apps/api
COPY packages/config packages/config
COPY packages/types packages/types
COPY packages/database packages/database

RUN pnpm --filter @willow/database generate \
  && pnpm --filter @willow/api... build

# `prisma generate` above is what downloads the engines, and this asserts they landed. A missing
# or wrong-target engine used to appear only when the image was run for the first time — as
# "Can't write to .../@prisma/engines please make sure you install "prisma" with the right
# permissions", which reads as a permissions bug and is really a detection bug. Checking here
# turns a failed deploy into a failed build, and prints which libssl target was chosen.
RUN set -eux; \
  dir=$(ls -d node_modules/.pnpm/@prisma+engines@*/node_modules/@prisma/engines); \
  test -d "$dir"; \
  ls -l "$dir"; \
  set -- "$dir"/libquery_engine-*; test -e "$1"; \
  set -- "$dir"/schema-engine-*; test -e "$1"

# ── Stage 2: runtime ───────────────────────────────────────────
FROM node:20.20.2-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

# dumb-init gives the Node process correct signal handling as PID 1; openssl is needed by
# the Prisma query engine.
RUN apt-get update \
  && apt-get install -y --no-install-recommends dumb-init openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# --chown because the runtime does not run as root. A COPY from a build stage arrives owned by
# root, and `USER node` cannot write to it — which the Prisma CLI does when it has to place an
# engine. The official Node images recommend this for the same reason.
COPY --from=build --chown=node:node /app ./

# Non-root user.
USER node

EXPOSE 4000 4001

# dumb-init forwards SIGTERM; Node exits cleanly so Prisma disconnects and sockets close.
ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "apps/api/dist/main.js"]

# Database migrations are NOT run on boot. Run them as a one-off container before each rollout —
# which is what `release_command` in fly.toml does, and what the `docker-build` CI job does:
#
#   docker build -f apps/api/Dockerfile -t willow-api .
#   docker run --rm -e DATABASE_URL \
#     willow-api node packages/database/node_modules/prisma/build/index.js migrate deploy \
#       --schema packages/database/prisma/schema.prisma
#
# There is no `api` service in docker-compose.yml to `docker compose run` — that file provides
# Postgres, Redis and MinIO for local development only, and nothing else. See docs/DEPLOY.md.
