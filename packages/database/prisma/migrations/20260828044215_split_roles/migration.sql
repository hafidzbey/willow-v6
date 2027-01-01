-- Split of the combined OrgRole enum into OrganizationRole, WorkspaceRole and PlatformRole
-- (founder amendment 2026-08-28). Roles are converted in place; no privilege is lost.
-- CreateEnum
CREATE TYPE "OrganizationRole" AS ENUM ('OWNER', 'ADMIN', 'MEMBER');

-- CreateEnum
CREATE TYPE "WorkspaceRole" AS ENUM ('ADMIN', 'MEMBER', 'GUEST');

-- CreateEnum
CREATE TYPE "PlatformRole" AS ENUM ('SUPPORT_OPERATOR', 'PLATFORM_ADMIN');

-- ══════════════════════════════════════════════════════════════════════
-- Hand-written in place of Prisma's generated statements.
--
-- Prisma proposed DROP COLUMN "role" followed by ADD COLUMN with a default.
-- That silently demotes every existing OWNER and ADMIN to MEMBER — a privilege
-- change disguised as a type change. These statements convert in place instead,
-- mapping the old combined enum onto the two new scoped ones.
--
-- Old OrgRole      → OrganizationRole   WorkspaceRole
--   OWNER            OWNER               ADMIN
--   ADMIN            ADMIN               ADMIN
--   WORKSPACE_ADMIN  MEMBER              ADMIN
--   MEMBER           MEMBER              MEMBER
--   GUEST            MEMBER              GUEST
--   SUPPORT_OPERATOR MEMBER              MEMBER   (see note below)
--
-- SUPPORT_OPERATOR must not survive as tenant membership — it is now a platform
-- role held outside tenant data. Any such row is reported before conversion so it
-- can be re-granted deliberately in platform_administrators, never inherited.
-- ══════════════════════════════════════════════════════════════════════

DO $$
DECLARE
  stray_support INTEGER;
BEGIN
  SELECT count(*) INTO stray_support
    FROM organization_members
   WHERE role::TEXT = 'SUPPORT_OPERATOR';

  IF stray_support > 0 THEN
    RAISE WARNING
      'Converted % organization_members row(s) from SUPPORT_OPERATOR to MEMBER. Re-grant platform access in platform_administrators.',
      stray_support;
  END IF;
END $$;

-- AlterTable — organization_invitations, converted in place
ALTER TABLE "organization_invitations"
  ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "organization_invitations"
  ALTER COLUMN "role" TYPE "OrganizationRole"
  USING (
    CASE "role"::TEXT
      WHEN 'OWNER' THEN 'OWNER'
      WHEN 'ADMIN' THEN 'ADMIN'
      ELSE 'MEMBER'
    END
  )::"OrganizationRole";
ALTER TABLE "organization_invitations"
  ALTER COLUMN "role" SET DEFAULT 'MEMBER';

-- AlterTable — organization_members, converted in place
ALTER TABLE "organization_members"
  ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "organization_members"
  ALTER COLUMN "role" TYPE "OrganizationRole"
  USING (
    CASE "role"::TEXT
      WHEN 'OWNER' THEN 'OWNER'
      WHEN 'ADMIN' THEN 'ADMIN'
      ELSE 'MEMBER'
    END
  )::"OrganizationRole";
ALTER TABLE "organization_members"
  ALTER COLUMN "role" SET DEFAULT 'MEMBER';

-- AlterTable — workspace_members, converted in place
ALTER TABLE "workspace_members"
  ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "workspace_members"
  ALTER COLUMN "role" TYPE "WorkspaceRole"
  USING (
    CASE "role"::TEXT
      WHEN 'OWNER'           THEN 'ADMIN'
      WHEN 'ADMIN'           THEN 'ADMIN'
      WHEN 'WORKSPACE_ADMIN' THEN 'ADMIN'
      WHEN 'GUEST'           THEN 'GUEST'
      ELSE 'MEMBER'
    END
  )::"WorkspaceRole";
ALTER TABLE "workspace_members"
  ALTER COLUMN "role" SET DEFAULT 'MEMBER';

-- DropEnum
DROP TYPE "OrgRole";

-- CreateTable
CREATE TABLE "platform_administrators" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "PlatformRole" NOT NULL,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "platform_administrators_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "platform_administrators_user_id_key" ON "platform_administrators"("user_id");

-- CreateIndex
CREATE INDEX "platform_administrators_role_revoked_at_idx" ON "platform_administrators"("role", "revoked_at");

-- AddForeignKey
ALTER TABLE "platform_administrators" ADD CONSTRAINT "platform_administrators_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
