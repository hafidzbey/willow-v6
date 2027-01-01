/*
  Warnings:

  - You are about to drop the column `phone_e164` on the `users` table. All the data in the column will be lost.
  - You are about to drop the column `phone_hash` on the `users` table. All the data in the column will be lost.
  - You are about to drop the `ai_action_items` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `ai_decisions` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `ai_entities` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `ai_memories` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `ai_requests` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `ai_summaries` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `ai_threads` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `call_participants` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `calls` table. If the table is not empty, all the data it contains will be lost.

*/
-- CreateEnum
CREATE TYPE "ConversationScope" AS ENUM ('PERSONAL', 'ORGANIZATION');

-- CreateEnum
CREATE TYPE "PrivacyMode" AS ENUM ('PRIVATE_ROOM', 'AI_WORKSPACE');

-- CreateEnum
CREATE TYPE "OrgRole" AS ENUM ('OWNER', 'ADMIN', 'WORKSPACE_ADMIN', 'MEMBER', 'GUEST', 'SUPPORT_OPERATOR');

-- CreateEnum
CREATE TYPE "PhoneVerificationState" AS ENUM ('PENDING', 'VERIFIED');

-- CreateEnum
CREATE TYPE "ConsentScope" AS ENUM ('CONTACT_DISCOVERY');

-- CreateEnum
CREATE TYPE "ConversationEventKind" AS ENUM ('MEMBER_JOINED', 'MEMBER_REMOVED', 'MEMBER_LEFT', 'ROLE_CHANGED', 'POLICY_CHANGED', 'PRIVACY_MODE_CHANGED', 'CREATED');

-- CreateEnum
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'PUBLISHED', 'FAILED');

-- CreateEnum
CREATE TYPE "AiJobKind" AS ENUM ('CATCH_UP', 'ASK', 'EXTRACT', 'EMBED');

-- CreateEnum
CREATE TYPE "AiJobStatus" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "AiArtifactKind" AS ENUM ('SUMMARY', 'ANSWER', 'EXTRACTION');

-- DropForeignKey
ALTER TABLE "ai_action_items" DROP CONSTRAINT "ai_action_items_source_message_id_fkey";

-- DropForeignKey
ALTER TABLE "ai_decisions" DROP CONSTRAINT "ai_decisions_source_message_id_fkey";

-- DropForeignKey
ALTER TABLE "ai_entities" DROP CONSTRAINT "ai_entities_source_message_id_fkey";

-- DropForeignKey
ALTER TABLE "ai_requests" DROP CONSTRAINT "ai_requests_thread_id_fkey";

-- DropForeignKey
ALTER TABLE "ai_requests" DROP CONSTRAINT "ai_requests_user_id_fkey";

-- DropForeignKey
ALTER TABLE "ai_summaries" DROP CONSTRAINT "ai_summaries_conversation_id_fkey";

-- DropForeignKey
ALTER TABLE "ai_threads" DROP CONSTRAINT "ai_threads_conversation_id_fkey";

-- DropForeignKey
ALTER TABLE "call_participants" DROP CONSTRAINT "call_participants_call_id_fkey";

-- DropForeignKey
ALTER TABLE "call_participants" DROP CONSTRAINT "call_participants_user_id_fkey";

-- DropForeignKey
ALTER TABLE "calls" DROP CONSTRAINT "calls_conversation_id_fkey";

-- DropForeignKey
ALTER TABLE "calls" DROP CONSTRAINT "calls_initiator_id_fkey";

-- DropIndex
DROP INDEX "users_phone_e164_key";

-- DropIndex
DROP INDEX "users_phone_hash_key";

-- AlterTable
ALTER TABLE "conversations" ADD COLUMN     "organization_id" UUID,
ADD COLUMN     "privacy_mode" "PrivacyMode" NOT NULL DEFAULT 'PRIVATE_ROOM',
ADD COLUMN     "scope" "ConversationScope" NOT NULL DEFAULT 'PERSONAL',
ADD COLUMN     "workspace_id" UUID;

-- AlterTable
ALTER TABLE "users" DROP COLUMN "phone_e164",
DROP COLUMN "phone_hash";

-- DropTable
DROP TABLE "ai_action_items";

-- DropTable
DROP TABLE "ai_decisions";

-- DropTable
DROP TABLE "ai_entities";

-- DropTable
DROP TABLE "ai_memories";

-- DropTable
DROP TABLE "ai_requests";

-- DropTable
DROP TABLE "ai_summaries";

-- DropTable
DROP TABLE "ai_threads";

-- DropTable
DROP TABLE "call_participants";

-- DropTable
DROP TABLE "calls";

-- DropEnum
DROP TYPE "AiTaskKind";

-- DropEnum
DROP TYPE "AiTier";

-- DropEnum
DROP TYPE "CallStatus";

-- DropEnum
DROP TYPE "CallType";

-- DropEnum
DROP TYPE "EntityKind";

-- DropEnum
DROP TYPE "MemoryKind";

-- CreateTable
CREATE TABLE "organizations" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "slug" CITEXT NOT NULL,
    "description" VARCHAR(500),
    "photo_url" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_members" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "OrgRole" NOT NULL DEFAULT 'MEMBER',
    "joined_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_at" TIMESTAMPTZ(3),

    CONSTRAINT "organization_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_invitations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "role" "OrgRole" NOT NULL DEFAULT 'MEMBER',
    "phone_lookup_hash" CHAR(64),
    "created_by_id" UUID NOT NULL,
    "max_uses" INTEGER,
    "use_count" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organization_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspaces" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" VARCHAR(500),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "workspaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_members" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "OrgRole" NOT NULL DEFAULT 'MEMBER',
    "joined_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_at" TIMESTAMPTZ(3),

    CONSTRAINT "workspace_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_policies" (
    "workspace_id" UUID NOT NULL,
    "ai_enabled" BOOLEAN NOT NULL DEFAULT false,
    "only_admins_can_post" BOOLEAN NOT NULL DEFAULT false,
    "read_receipts_enabled" BOOLEAN NOT NULL DEFAULT true,
    "guests_see_history" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "workspace_policies_pkey" PRIMARY KEY ("workspace_id")
);

-- CreateTable
CREATE TABLE "guests" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "invited_by_id" UUID NOT NULL,
    "history_from_seq" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "guests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_phones" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "phone_ciphertext" TEXT NOT NULL,
    "phone_iv" VARCHAR(32) NOT NULL,
    "phone_auth_tag" VARCHAR(32) NOT NULL,
    "encryption_key_version" INTEGER NOT NULL DEFAULT 1,
    "lookup_hash" CHAR(64) NOT NULL,
    "lookup_key_version" INTEGER NOT NULL DEFAULT 1,
    "verification_state" "PhoneVerificationState" NOT NULL DEFAULT 'PENDING',
    "verified_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_phones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contact_match_consents" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "scope" "ConsentScope" NOT NULL DEFAULT 'CONTACT_DISCOVERY',
    "policy_version" VARCHAR(32) NOT NULL,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "contact_match_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "message_tombstones" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "deleted_by_id" UUID NOT NULL,
    "reason" VARCHAR(120),
    "deleted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_tombstones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversation_events" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "kind" "ConversationEventKind" NOT NULL,
    "actor_id" UUID,
    "subject_user_id" UUID,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversation_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transactional_outbox" (
    "id" UUID NOT NULL,
    "event_type" VARCHAR(64) NOT NULL,
    "schema_version" INTEGER NOT NULL DEFAULT 1,
    "conversation_id" UUID,
    "conversation_seq" INTEGER,
    "organization_id" UUID,
    "payload" JSONB NOT NULL,
    "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" VARCHAR(400),
    "available_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transactional_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_processing_consents" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "policy_version" VARCHAR(32) NOT NULL,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "ai_processing_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_jobs" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "requested_by_id" UUID NOT NULL,
    "kind" "AiJobKind" NOT NULL,
    "status" "AiJobStatus" NOT NULL DEFAULT 'QUEUED',
    "idempotency_key" VARCHAR(128) NOT NULL,
    "from_seq" INTEGER,
    "to_seq" INTEGER,
    "error_code" VARCHAR(80),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),

    CONSTRAINT "ai_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_artifacts" (
    "id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "kind" "AiArtifactKind" NOT NULL,
    "body" JSONB NOT NULL,
    "schema_version" VARCHAR(16) NOT NULL,
    "prompt_version" VARCHAR(32) NOT NULL,
    "grounded" BOOLEAN NOT NULL DEFAULT true,
    "from_seq" INTEGER,
    "to_seq" INTEGER,
    "language" VARCHAR(8) NOT NULL DEFAULT 'en',
    "generated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_artifacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_artifact_sources" (
    "id" UUID NOT NULL,
    "artifact_id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "claim_path" VARCHAR(120) NOT NULL,
    "excerpt" VARCHAR(500) NOT NULL,

    CONSTRAINT "ai_artifact_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_usage_ledger" (
    "id" UUID NOT NULL,
    "job_id" UUID,
    "user_id" UUID,
    "organization_id" UUID,
    "conversation_id" UUID,
    "feature" VARCHAR(48) NOT NULL,
    "route" VARCHAR(48) NOT NULL,
    "provider" VARCHAR(40) NOT NULL,
    "model" VARCHAR(80) NOT NULL,
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "cost_usd" DECIMAL(12,6) NOT NULL DEFAULT 0,
    "latency_ms" INTEGER NOT NULL DEFAULT 0,
    "succeeded" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_usage_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memory_processor_cursors" (
    "conversation_id" UUID NOT NULL,
    "processed_to_seq" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "memory_processor_cursors_pkey" PRIMARY KEY ("conversation_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organizations_slug_key" ON "organizations"("slug");

-- CreateIndex
CREATE INDEX "organization_members_user_id_removed_at_idx" ON "organization_members"("user_id", "removed_at");

-- CreateIndex
CREATE UNIQUE INDEX "organization_members_organization_id_user_id_key" ON "organization_members"("organization_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "organization_invitations_code_key" ON "organization_invitations"("code");

-- CreateIndex
CREATE INDEX "organization_invitations_organization_id_revoked_at_idx" ON "organization_invitations"("organization_id", "revoked_at");

-- CreateIndex
CREATE INDEX "workspaces_organization_id_deleted_at_idx" ON "workspaces"("organization_id", "deleted_at");

-- CreateIndex
CREATE INDEX "workspace_members_user_id_removed_at_idx" ON "workspace_members"("user_id", "removed_at");

-- CreateIndex
CREATE UNIQUE INDEX "workspace_members_workspace_id_user_id_key" ON "workspace_members"("workspace_id", "user_id");

-- CreateIndex
CREATE INDEX "guests_user_id_revoked_at_idx" ON "guests"("user_id", "revoked_at");

-- CreateIndex
CREATE UNIQUE INDEX "guests_workspace_id_user_id_key" ON "guests"("workspace_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_phones_user_id_key" ON "user_phones"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_phones_lookup_hash_key" ON "user_phones"("lookup_hash");

-- CreateIndex
CREATE INDEX "user_phones_lookup_key_version_idx" ON "user_phones"("lookup_key_version");

-- CreateIndex
CREATE INDEX "contact_match_consents_user_id_scope_revoked_at_idx" ON "contact_match_consents"("user_id", "scope", "revoked_at");

-- CreateIndex
CREATE UNIQUE INDEX "message_tombstones_message_id_key" ON "message_tombstones"("message_id");

-- CreateIndex
CREATE INDEX "conversation_events_conversation_id_seq_idx" ON "conversation_events"("conversation_id", "seq" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "conversation_events_conversation_id_seq_key" ON "conversation_events"("conversation_id", "seq");

-- CreateIndex
CREATE INDEX "transactional_outbox_status_available_at_idx" ON "transactional_outbox"("status", "available_at");

-- CreateIndex
CREATE INDEX "transactional_outbox_conversation_id_conversation_seq_idx" ON "transactional_outbox"("conversation_id", "conversation_seq");

-- CreateIndex
CREATE INDEX "ai_processing_consents_conversation_id_revoked_at_idx" ON "ai_processing_consents"("conversation_id", "revoked_at");

-- CreateIndex
CREATE UNIQUE INDEX "ai_processing_consents_conversation_id_user_id_policy_versi_key" ON "ai_processing_consents"("conversation_id", "user_id", "policy_version");

-- CreateIndex
CREATE UNIQUE INDEX "ai_jobs_idempotency_key_key" ON "ai_jobs"("idempotency_key");

-- CreateIndex
CREATE INDEX "ai_jobs_conversation_id_created_at_idx" ON "ai_jobs"("conversation_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "ai_artifacts_job_id_key" ON "ai_artifacts"("job_id");

-- CreateIndex
CREATE INDEX "ai_artifacts_conversation_id_generated_at_idx" ON "ai_artifacts"("conversation_id", "generated_at" DESC);

-- CreateIndex
CREATE INDEX "ai_artifact_sources_message_id_idx" ON "ai_artifact_sources"("message_id");

-- CreateIndex
CREATE UNIQUE INDEX "ai_artifact_sources_artifact_id_claim_path_message_id_key" ON "ai_artifact_sources"("artifact_id", "claim_path", "message_id");

-- CreateIndex
CREATE INDEX "ai_usage_ledger_organization_id_created_at_idx" ON "ai_usage_ledger"("organization_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "ai_usage_ledger_created_at_idx" ON "ai_usage_ledger"("created_at" DESC);

-- CreateIndex
CREATE INDEX "conversations_organization_id_last_message_at_idx" ON "conversations"("organization_id", "last_message_at" DESC);

-- CreateIndex
CREATE INDEX "conversations_workspace_id_last_message_at_idx" ON "conversations"("workspace_id", "last_message_at" DESC);

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_invitations" ADD CONSTRAINT "organization_invitations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_policies" ADD CONSTRAINT "workspace_policies_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guests" ADD CONSTRAINT "guests_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guests" ADD CONSTRAINT "guests_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guests" ADD CONSTRAINT "guests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_phones" ADD CONSTRAINT "user_phones_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_match_consents" ADD CONSTRAINT "contact_match_consents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_tombstones" ADD CONSTRAINT "message_tombstones_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_events" ADD CONSTRAINT "conversation_events_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_processing_consents" ADD CONSTRAINT "ai_processing_consents_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_jobs" ADD CONSTRAINT "ai_jobs_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_artifacts" ADD CONSTRAINT "ai_artifacts_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "ai_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_artifacts" ADD CONSTRAINT "ai_artifacts_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_artifact_sources" ADD CONSTRAINT "ai_artifact_sources_artifact_id_fkey" FOREIGN KEY ("artifact_id") REFERENCES "ai_artifacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_artifact_sources" ADD CONSTRAINT "ai_artifact_sources_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_usage_ledger" ADD CONSTRAINT "ai_usage_ledger_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memory_processor_cursors" ADD CONSTRAINT "memory_processor_cursors_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ═══════════════════════════════════════════════════════════════════════
-- Hand-written constraints. Prisma cannot express CHECK constraints, and
-- these two are the enforcement points for ADR-0002 and ADR-0004.
-- Without them, tenancy and the AI privacy boundary would live only in
-- application code — one forgotten branch away from a leak.
-- ═══════════════════════════════════════════════════════════════════════

-- ADR-0002: a conversation is either PERSONAL with no tenant, or ORGANIZATION
-- with both an organization and a workspace. There is no third state.
ALTER TABLE "conversations"
  ADD CONSTRAINT "conversation_scope_tenancy" CHECK (
    (scope = 'PERSONAL'
       AND organization_id IS NULL
       AND workspace_id IS NULL)
    OR
    (scope = 'ORGANIZATION'
       AND organization_id IS NOT NULL
       AND workspace_id IS NOT NULL)
  );

-- ADR-0004 / ADR-0002: a personal conversation can never be an AI Workspace in
-- closed beta. This is the first of two independent gates; the ingestion filter
-- on scope is the second.
ALTER TABLE "conversations"
  ADD CONSTRAINT "personal_conversation_ai_off" CHECK (
    NOT (scope = 'PERSONAL' AND privacy_mode = 'AI_WORKSPACE')
  );

-- ADR-0004: no AI processing consent may reference a conversation that is not an
-- AI Workspace. Enforced with a trigger because a CHECK cannot reference another
-- table.
CREATE OR REPLACE FUNCTION assert_ai_consent_target() RETURNS TRIGGER AS $$
DECLARE
  target_scope        TEXT;
  target_privacy_mode TEXT;
BEGIN
  SELECT scope::TEXT, privacy_mode::TEXT
    INTO target_scope, target_privacy_mode
    FROM conversations
   WHERE id = NEW.conversation_id;

  IF target_scope IS NULL THEN
    RAISE EXCEPTION 'ai_processing_consents references a conversation that does not exist';
  END IF;

  IF target_scope = 'PERSONAL' THEN
    RAISE EXCEPTION 'AI processing consent is not permitted on a personal conversation (ADR-0002)';
  END IF;

  IF target_privacy_mode <> 'AI_WORKSPACE' THEN
    RAISE EXCEPTION 'AI processing consent requires privacy_mode = AI_WORKSPACE (ADR-0004)';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ai_consent_target_check
  BEFORE INSERT OR UPDATE ON "ai_processing_consents"
  FOR EACH ROW EXECUTE FUNCTION assert_ai_consent_target();

-- Partial index: the outbox publisher only ever scans pending rows.
CREATE INDEX "transactional_outbox_pending_idx"
  ON "transactional_outbox" (available_at)
  WHERE status = 'PENDING';
