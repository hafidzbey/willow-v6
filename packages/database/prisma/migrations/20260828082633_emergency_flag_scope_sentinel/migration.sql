/*
  Warnings:

  - Made the column `scope_id` on table `emergency_flags` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE "emergency_flags" ALTER COLUMN "scope_id" SET NOT NULL,
ALTER COLUMN "scope_id" SET DATA TYPE VARCHAR(64);
