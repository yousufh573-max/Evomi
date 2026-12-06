-- CreateEnum
CREATE TYPE "ProviderActionKind" AS ENUM ('BALANCE_ADD', 'BALANCE_REMOVE', 'KEY_RESET');

-- AlterTable
ALTER TABLE "ProviderAction" ADD COLUMN     "checkAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "evidence" JSONB,
ADD COLUMN     "kind" "ProviderActionKind" NOT NULL DEFAULT 'BALANCE_ADD',
ADD COLUMN     "nextCheckAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "ProvisionAttempt" ADD COLUMN     "checkAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "evidence" JSONB,
ADD COLUMN     "nextCheckAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "ProviderAction_status_nextCheckAt_idx" ON "ProviderAction"("status", "nextCheckAt");

-- CreateIndex
CREATE INDEX "ProvisionAttempt_status_nextCheckAt_idx" ON "ProvisionAttempt"("status", "nextCheckAt");

