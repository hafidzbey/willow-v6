# Phase 6 — embeddings (NOT YET APPLIED)

This directory holds the pgvector schema addition for Phase 6 (AI). It is **not** a Prisma
migration and is not applied by `pnpm db:migrate`.

It lives outside `prisma/migrations/` on purpose. Embeddings are Phase 6 work
(`docs/ROADMAP.md`), and shipping the table in the Phase 1 baseline would mean every developer
needs pgvector installed to run an auth-only application — a dependency the current phase does
not earn.

## To apply in Phase 6

1. Install pgvector (`brew install pgvector`, or use the `pgvector/pgvector:pg16` image that
   `docker-compose.yml` already specifies).
2. Restore the `Embedding` model to `prisma/schema.prisma` from `embeddings.prisma` below,
   and add `pgvector(map: "vector")` back to the datasource `extensions` list.
3. Run `pnpm db:migrate` to generate the migration.
4. Add the HNSW index from `indexes.sql` — Prisma cannot express it, so it belongs in the
   generated migration's SQL.
