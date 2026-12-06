-- CreateEnum
CREATE TYPE "BinancePaymentStatus" AS ENUM ('AWAITING_PAYMENT', 'CHECKING', 'PROOF_REQUIRED', 'REVIEW_REQUIRED', 'PAID', 'EXPIRED', 'CANCELLED', 'REJECTED');

-- CreateEnum
CREATE TYPE "BinancePaymentProofType" AS ENUM ('TRANSACTION_ID', 'SCREENSHOT');

-- CreateTable
CREATE TABLE "BinanceSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "payId" TEXT,
    "apiKeyEncrypted" TEXT,
    "apiSecretEncrypted" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BinanceSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BinancePayment" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "listAmountCents" INTEGER NOT NULL,
    "discountAmountCents" INTEGER NOT NULL DEFAULT 0,
    "payableAmountCents" INTEGER NOT NULL,
    "expectedAmountMills" INTEGER NOT NULL,
    "couponCodeSnapshot" TEXT,
    "couponDiscountPercent" INTEGER,
    "couponMinimumRateCents" INTEGER,
    "payId" TEXT NOT NULL,
    "status" "BinancePaymentStatus" NOT NULL DEFAULT 'AWAITING_PAYMENT',
    "paidAmount" TEXT,
    "providerTransactionId" TEXT,
    "activeUserKey" TEXT,
    "activeAmountKey" INTEGER,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "checkAttempt" INTEGER NOT NULL DEFAULT 0,
    "nextCheckAt" TIMESTAMP(3),
    "lastCheckedAt" TIMESTAMP(3),
    "proofDeadline" TIMESTAMP(3),
    "proofType" "BinancePaymentProofType",
    "proofTransactionId" TEXT,
    "proofSubmittedAt" TIMESTAMP(3),
    "reviewReason" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BinancePayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentProofImage" (
    "paymentId" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentProofImage_pkey" PRIMARY KEY ("paymentId")
);

-- CreateIndex
CREATE UNIQUE INDEX "BinancePayment_transactionId_key" ON "BinancePayment"("transactionId");

-- CreateIndex
CREATE UNIQUE INDEX "BinancePayment_providerTransactionId_key" ON "BinancePayment"("providerTransactionId");

-- CreateIndex
CREATE UNIQUE INDEX "BinancePayment_activeUserKey_key" ON "BinancePayment"("activeUserKey");

-- CreateIndex
CREATE UNIQUE INDEX "BinancePayment_activeAmountKey_key" ON "BinancePayment"("activeAmountKey");

-- CreateIndex
CREATE UNIQUE INDEX "BinancePayment_proofTransactionId_key" ON "BinancePayment"("proofTransactionId");

-- CreateIndex
CREATE INDEX "BinancePayment_status_nextCheckAt_idx" ON "BinancePayment"("status", "nextCheckAt");

-- CreateIndex
CREATE INDEX "BinancePayment_status_expiresAt_idx" ON "BinancePayment"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "BinancePayment_status_proofDeadline_idx" ON "BinancePayment"("status", "proofDeadline");

-- CreateIndex
CREATE INDEX "BinancePayment_userId_createdAt_idx" ON "BinancePayment"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "BinancePayment_expectedAmountMills_updatedAt_idx" ON "BinancePayment"("expectedAmountMills", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentProofImage_sha256_key" ON "PaymentProofImage"("sha256");

-- AddForeignKey
ALTER TABLE "BinancePayment" ADD CONSTRAINT "BinancePayment_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BinancePayment" ADD CONSTRAINT "BinancePayment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentProofImage" ADD CONSTRAINT "PaymentProofImage_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "BinancePayment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

