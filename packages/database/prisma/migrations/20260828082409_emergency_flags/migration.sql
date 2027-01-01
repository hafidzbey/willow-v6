-- CreateEnum
CREATE TYPE "FlagScope" AS ENUM ('GLOBAL', 'ORGANIZATION', 'WORKSPACE');

-- CreateTable
CREATE TABLE "emergency_flags" (
    "id" UUID NOT NULL,
    "scope" "FlagScope" NOT NULL,
    "scope_id" UUID,
    "flag" VARCHAR(64) NOT NULL,
    "engaged" BOOLEAN NOT NULL DEFAULT false,
    "reason" VARCHAR(300),
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "emergency_flags_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "emergency_flags_engaged_idx" ON "emergency_flags"("engaged");

-- CreateIndex
CREATE UNIQUE INDEX "emergency_flags_scope_scope_id_flag_key" ON "emergency_flags"("scope", "scope_id", "flag");
