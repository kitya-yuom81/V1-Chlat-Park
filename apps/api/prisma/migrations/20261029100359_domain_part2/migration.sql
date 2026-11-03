-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('PENDING_CLAIM', 'ACTIVE', 'EXIT_PENDING', 'COMPLETED', 'CANCELLED', 'MANUAL_REVIEW');

-- CreateEnum
CREATE TYPE "TicketStatus" AS ENUM ('ISSUED', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'PENDING', 'PAID', 'FAILED', 'EXEMPT', 'VOIDED');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'KHQR_MANUAL', 'OTHER_MANUAL');

-- CreateEnum
CREATE TYPE "ReviewCategory" AS ENUM ('PLATE_MISMATCH', 'TICKET_DISPUTE', 'PAYMENT_DISPUTE', 'LOST_TICKET', 'OTHER');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('OPEN', 'RESOLVED');

-- CreateTable
CREATE TABLE "parking_sessions" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "plateIdOriginal" TEXT NOT NULL,
    "plateIdNormalized" TEXT NOT NULL,
    "plateDigest" TEXT,
    "guestUserId" UUID,
    "status" "SessionStatus" NOT NULL DEFAULT 'PENDING_CLAIM',
    "entryAt" TIMESTAMPTZ(3),
    "exitAt" TIMESTAMPTZ(3),
    "pricingPolicyId" UUID,
    "pricingPolicyVersion" INTEGER,
    "feeAmountMinor" INTEGER,
    "feeCurrency" TEXT,
    "createdByGuardId" UUID,
    "completedByGuardId" UUID,
    "rowVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "parking_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entry_claims" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "claimTokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "claimedAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),
    "revokedReason" TEXT,
    "issuedToGuardId" UUID,
    "issuedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "entry_claims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tickets" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "publicReference" TEXT NOT NULL,
    "tokenHash" TEXT,
    "plateDigest" TEXT,
    "status" "TicketStatus" NOT NULL DEFAULT 'ISSUED',
    "issuedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMPTZ(3),
    "revokedReason" TEXT,
    "guestUserId" UUID,
    "linkedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "providerReference" TEXT,
    "confirmedByGuardId" UUID,
    "confirmedAt" TIMESTAMPTZ(3),
    "capturedAt" TIMESTAMPTZ(3),
    "exemptionReason" TEXT,
    "voidedReason" TEXT,
    "voidedById" UUID,
    "reason" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_cases" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "category" "ReviewCategory" NOT NULL,
    "status" "ReviewStatus" NOT NULL DEFAULT 'OPEN',
    "openedById" UUID NOT NULL,
    "openedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedById" UUID,
    "resolvedAt" TIMESTAMPTZ(3),
    "resolution" TEXT,
    "resolvedTo" "SessionStatus",
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "review_cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "siteId" UUID,
    "actorUserId" UUID,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "reason" TEXT,
    "metadataJson" JSONB NOT NULL DEFAULT '{}',
    "requestId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "parking_sessions_siteId_status_idx" ON "parking_sessions"("siteId", "status");

-- CreateIndex
CREATE INDEX "parking_sessions_siteId_createdAt_idx" ON "parking_sessions"("siteId", "createdAt");

-- CreateIndex
CREATE INDEX "parking_sessions_plateDigest_idx" ON "parking_sessions"("plateDigest");

-- CreateIndex
CREATE INDEX "parking_sessions_plateIdNormalized_siteId_idx" ON "parking_sessions"("plateIdNormalized", "siteId");

-- CreateIndex
CREATE UNIQUE INDEX "entry_claims_claimTokenHash_key" ON "entry_claims"("claimTokenHash");

-- CreateIndex
CREATE INDEX "entry_claims_sessionId_idx" ON "entry_claims"("sessionId");

-- CreateIndex
CREATE INDEX "entry_claims_expiresAt_idx" ON "entry_claims"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "tickets_sessionId_key" ON "tickets"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "tickets_publicReference_key" ON "tickets"("publicReference");

-- CreateIndex
CREATE UNIQUE INDEX "tickets_tokenHash_key" ON "tickets"("tokenHash");

-- CreateIndex
CREATE INDEX "tickets_guestUserId_idx" ON "tickets"("guestUserId");

-- CreateIndex
CREATE INDEX "tickets_status_idx" ON "tickets"("status");

-- CreateIndex
CREATE INDEX "payments_sessionId_status_idx" ON "payments"("sessionId", "status");

-- CreateIndex
CREATE INDEX "payments_siteId_capturedAt_idx" ON "payments"("siteId", "capturedAt");

-- CreateIndex
CREATE INDEX "payments_status_idx" ON "payments"("status");

-- CreateIndex
CREATE UNIQUE INDEX "payments_one_paid_per_session" ON "payments"("sessionId") WHERE (status = 'PAID');

-- CreateIndex
CREATE INDEX "review_cases_siteId_status_idx" ON "review_cases"("siteId", "status");

-- CreateIndex
CREATE INDEX "review_cases_sessionId_idx" ON "review_cases"("sessionId");

-- CreateIndex
CREATE INDEX "audit_logs_siteId_createdAt_idx" ON "audit_logs"("siteId", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_actorUserId_createdAt_idx" ON "audit_logs"("actorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_action_createdAt_idx" ON "audit_logs"("action", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_entityType_entityId_idx" ON "audit_logs"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "audit_logs_createdAt_idx" ON "audit_logs"("createdAt");

-- AddForeignKey
ALTER TABLE "parking_sessions" ADD CONSTRAINT "parking_sessions_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "parking_sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parking_sessions" ADD CONSTRAINT "parking_sessions_pricingPolicyId_fkey" FOREIGN KEY ("pricingPolicyId") REFERENCES "pricing_policies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entry_claims" ADD CONSTRAINT "entry_claims_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "parking_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "parking_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_guestUserId_fkey" FOREIGN KEY ("guestUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "parking_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "parking_sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_cases" ADD CONSTRAINT "review_cases_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "parking_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_cases" ADD CONSTRAINT "review_cases_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "parking_sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
