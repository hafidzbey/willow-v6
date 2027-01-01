-- Phase 6. Prisma has no syntax for vector index operator classes, so this is applied as
-- raw SQL inside the generated migration.

-- Permission filter first: every retrieval joins conversation_members, and Postgres should be
-- able to narrow by conversation before it scans vectors (§46).
CREATE INDEX IF NOT EXISTS embeddings_conversation_id_idx
  ON embeddings (conversation_id);

-- Cosine similarity over 1536-dimension embeddings.
CREATE INDEX IF NOT EXISTS embeddings_embedding_hnsw_idx
  ON embeddings USING hnsw (embedding vector_cosine_ops);
