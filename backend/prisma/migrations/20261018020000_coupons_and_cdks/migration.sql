-- CreateEnum
CREATE TYPE "CouponUsageStatus" AS ENUM ('RESERVED', 'CONSUMED', 'RELEASED');

-- CreateEnum
CREATE TYPE "CdkCodeStatus" AS ENUM ('ACTIVE', 'CLAIMED', 'DISABLED');

-- CreateTable
CREATE TABLE "Coupon" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT,
    "discountPercent" INTEGER NOT NULL,
    "minimumRateCents" INTEGER NOT NULL,
    "minTrafficGb" INTEGER NOT NULL DEFAULT 1,
    "maxTrafficGb" INTEGER NOT NULL DEFAULT 100,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "maxUses" INTEGER,
    "perUserLimit" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "disabledById" TEXT,
    "disabledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Coupon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CouponUsage" (
    "id" TEXT NOT NULL,
    "couponId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "status" "CouponUsageStatus" NOT NULL DEFAULT 'RESERVED',
    "amountGb" INTEGER NOT NULL,
    "listAmountCents" INTEGER NOT NULL,
    "discountAmountCents" INTEGER NOT NULL,
    "payableAmountCents" INTEGER NOT NULL,
    "reservedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "consumedAt" TIMESTAMP(3),
    "releasedAt" TIMESTAMP(3),

    CONSTRAINT "CouponUsage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CdkBatch" (
    "id" TEXT NOT NULL,
    "amountGb" INTEGER NOT NULL,
    "label" TEXT,
    "expiresAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CdkBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CdkCode" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "codeEncrypted" TEXT NOT NULL,
    "codeLookup" TEXT NOT NULL,
    "codeSuffix" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "status" "CdkCodeStatus" NOT NULL DEFAULT 'ACTIVE',
    "redeemerId" TEXT,
    "transactionId" TEXT,
    "redeemedAt" TIMESTAMP(3),
    "disabledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CdkCode_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Coupon_code_key" ON "Coupon"("code");

-- CreateIndex
CREATE INDEX "Coupon_createdAt_idx" ON "Coupon"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CouponUsage_transactionId_key" ON "CouponUsage"("transactionId");

-- CreateIndex
CREATE INDEX "CouponUsage_couponId_status_idx" ON "CouponUsage"("couponId", "status");

-- CreateIndex
CREATE INDEX "CouponUsage_couponId_userId_status_idx" ON "CouponUsage"("couponId", "userId", "status");

-- CreateIndex
CREATE INDEX "CouponUsage_userId_reservedAt_idx" ON "CouponUsage"("userId", "reservedAt");

-- CreateIndex
CREATE INDEX "CdkBatch_createdAt_idx" ON "CdkBatch"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CdkCode_codeLookup_key" ON "CdkCode"("codeLookup");

-- CreateIndex
CREATE UNIQUE INDEX "CdkCode_transactionId_key" ON "CdkCode"("transactionId");

-- CreateIndex
CREATE INDEX "CdkCode_batchId_status_idx" ON "CdkCode"("batchId", "status");

-- CreateIndex
CREATE INDEX "CdkCode_status_expiresAt_idx" ON "CdkCode"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "CdkCode_codeSuffix_idx" ON "CdkCode"("codeSuffix");

-- CreateIndex
CREATE INDEX "CdkCode_redeemerId_idx" ON "CdkCode"("redeemerId");

-- AddForeignKey
ALTER TABLE "CouponUsage" ADD CONSTRAINT "CouponUsage_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CouponUsage" ADD CONSTRAINT "CouponUsage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CouponUsage" ADD CONSTRAINT "CouponUsage_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CdkCode" ADD CONSTRAINT "CdkCode_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "CdkBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CdkCode" ADD CONSTRAINT "CdkCode_redeemerId_fkey" FOREIGN KEY ("redeemerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CdkCode" ADD CONSTRAINT "CdkCode_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

