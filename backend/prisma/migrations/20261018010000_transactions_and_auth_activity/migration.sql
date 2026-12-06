-- CreateEnum
CREATE TYPE "AuthActivityEvent" AS ENUM ('REGISTER', 'LOGIN');

-- CreateEnum
CREATE TYPE "AuthActivityOutcome" AS ENUM ('SUCCESS', 'INVALID_CREDENTIALS', 'RATE_LIMITED', 'ROLE_DENIED');

-- CreateEnum
CREATE TYPE "AuthActivitySurface" AS ENUM ('CUSTOMER', 'ADMIN');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TransactionStatus" ADD VALUE 'PROCESSING';
ALTER TYPE "TransactionStatus" ADD VALUE 'REVIEW_REQUIRED';
ALTER TYPE "TransactionStatus" ADD VALUE 'FAILED';

-- AlterTable
ALTER TABLE "ProviderAction" ADD COLUMN     "transactionId" TEXT;

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "adminNotes" TEXT,
ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedById" TEXT,
ADD COLUMN     "balanceAfterMb" INTEGER,
ADD COLUMN     "balanceBeforeMb" INTEGER,
ADD COLUMN     "failureCategory" TEXT,
ADD COLUMN     "fulfilAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "proofReference" TEXT;

-- CreateTable
CREATE TABLE "AuthActivity" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "emailFingerprint" TEXT NOT NULL,
    "event" "AuthActivityEvent" NOT NULL,
    "outcome" "AuthActivityOutcome" NOT NULL,
    "surface" "AuthActivitySurface" NOT NULL,
    "ipAddress" TEXT NOT NULL,
    "userAgent" TEXT,
    "timezone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthActivity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AuthActivity_createdAt_idx" ON "AuthActivity"("createdAt");

-- CreateIndex
CREATE INDEX "AuthActivity_userId_createdAt_idx" ON "AuthActivity"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ProviderAction_transactionId_idx" ON "ProviderAction"("transactionId");

-- CreateIndex
CREATE INDEX "Transaction_status_updatedAt_idx" ON "Transaction"("status", "updatedAt");

-- AddForeignKey
ALTER TABLE "ProviderAction" ADD CONSTRAINT "ProviderAction_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthActivity" ADD CONSTRAINT "AuthActivity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

