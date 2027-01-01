-- CreateEnum
CREATE TYPE "ExclusionRole" AS ENUM ('AUTHOR', 'ADMIN');

-- AlterTable
ALTER TABLE "ai_artifacts" ADD COLUMN     "invalidated_at" TIMESTAMPTZ(3),
ADD COLUMN     "invalidation_reason" VARCHAR(120);

-- AlterTable
ALTER TABLE "messages" ADD COLUMN     "excluded_at" TIMESTAMPTZ(3),
ADD COLUMN     "excluded_by_id" UUID,
ADD COLUMN     "excluded_by_role" "ExclusionRole";
