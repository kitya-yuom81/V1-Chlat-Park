-- CreateEnum
CREATE TYPE "SessionEntryMethod" AS ENUM ('SMARTPASS', 'GUEST_QR', 'GUARD_MANUAL');

-- CreateEnum
CREATE TYPE "MotorcycleRiderStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED');

-- CreateEnum
CREATE TYPE "MotorcycleRiderRole" AS ENUM ('PRIMARY', 'ADDITIONAL');

-- AlterEnum
ALTER TYPE "PaymentMethod" ADD VALUE 'KHQR';

-- AlterTable
ALTER TABLE "security_guards" ADD COLUMN     "guardCode" VARCHAR(20);

-- AlterTable
ALTER TABLE "parking_sessions" ADD COLUMN     "entryMethod" "SessionEntryMethod" NOT NULL DEFAULT 'GUARD_MANUAL',
ADD COLUMN     "motorcycleId" UUID,
ADD COLUMN     "riderUserId" UUID;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "provider" TEXT;

-- CreateTable
CREATE TABLE "rider_profiles" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "fullName" VARCHAR(120) NOT NULL,
    "institution" VARCHAR(160) NOT NULL,
    "studentId" VARCHAR(40),
    "phoneVerifiedAt" TIMESTAMPTZ(3),
    "photoKey" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "rider_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "motorcycles" (
    "id" UUID NOT NULL,
    "plateIdOriginal" TEXT NOT NULL,
    "plateIdNormalized" TEXT NOT NULL,
    "plateDigest" TEXT NOT NULL,
    "brand" VARCHAR(60) NOT NULL,
    "model" VARCHAR(60) NOT NULL,
    "colour" VARCHAR(40) NOT NULL,
    "photoKey" TEXT,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "motorcycles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "motorcycle_riders" (
    "id" UUID NOT NULL,
    "motorcycleId" UUID NOT NULL,
    "riderUserId" UUID NOT NULL,
    "role" "MotorcycleRiderRole" NOT NULL DEFAULT 'PRIMARY',
    "status" "MotorcycleRiderStatus" NOT NULL DEFAULT 'PENDING',
    "registrationTokenHash" TEXT,
    "registrationExpiresAt" TIMESTAMPTZ(3),
    "reviewedByGuardId" UUID,
    "reviewedAtSiteId" UUID,
    "reviewedAt" TIMESTAMPTZ(3),
    "rejectionReason" TEXT,
    "revokedAt" TIMESTAMPTZ(3),
    "revokedReason" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "motorcycle_riders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exit_passes" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "usedAt" TIMESTAMPTZ(3),
    "usedByGuardId" UUID,
    "revokedAt" TIMESTAMPTZ(3),
    "revokedReason" TEXT,
    "issuedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exit_passes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "rider_profiles_userId_key" ON "rider_profiles"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "motorcycles_plateIdNormalized_key" ON "motorcycles"("plateIdNormalized");

-- CreateIndex
CREATE INDEX "motorcycles_plateDigest_idx" ON "motorcycles"("plateDigest");

-- CreateIndex
CREATE UNIQUE INDEX "motorcycle_riders_registrationTokenHash_key" ON "motorcycle_riders"("registrationTokenHash");

-- CreateIndex
CREATE INDEX "motorcycle_riders_riderUserId_idx" ON "motorcycle_riders"("riderUserId");

-- CreateIndex
CREATE INDEX "motorcycle_riders_status_createdAt_idx" ON "motorcycle_riders"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "motorcycle_riders_motorcycleId_riderUserId_key" ON "motorcycle_riders"("motorcycleId", "riderUserId");

-- CreateIndex
CREATE UNIQUE INDEX "motorcycle_riders_one_primary" ON "motorcycle_riders"("motorcycleId") WHERE (role = 'PRIMARY' AND status IN ('PENDING', 'APPROVED'));

-- CreateIndex
CREATE UNIQUE INDEX "exit_passes_tokenHash_key" ON "exit_passes"("tokenHash");

-- CreateIndex
CREATE INDEX "exit_passes_sessionId_idx" ON "exit_passes"("sessionId");

-- CreateIndex
CREATE INDEX "exit_passes_expiresAt_idx" ON "exit_passes"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "security_guards_guardCode_key" ON "security_guards"("guardCode");

-- CreateIndex
CREATE INDEX "parking_sessions_riderUserId_createdAt_idx" ON "parking_sessions"("riderUserId", "createdAt");

-- CreateIndex
CREATE INDEX "parking_sessions_motorcycleId_idx" ON "parking_sessions"("motorcycleId");

-- CreateIndex
CREATE UNIQUE INDEX "payments_provider_providerReference_key" ON "payments"("provider", "providerReference");

-- AddForeignKey
ALTER TABLE "parking_sessions" ADD CONSTRAINT "parking_sessions_riderUserId_fkey" FOREIGN KEY ("riderUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parking_sessions" ADD CONSTRAINT "parking_sessions_motorcycleId_fkey" FOREIGN KEY ("motorcycleId") REFERENCES "motorcycles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rider_profiles" ADD CONSTRAINT "rider_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "motorcycle_riders" ADD CONSTRAINT "motorcycle_riders_motorcycleId_fkey" FOREIGN KEY ("motorcycleId") REFERENCES "motorcycles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "motorcycle_riders" ADD CONSTRAINT "motorcycle_riders_riderUserId_fkey" FOREIGN KEY ("riderUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exit_passes" ADD CONSTRAINT "exit_passes_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "parking_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exit_passes" ADD CONSTRAINT "exit_passes_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
