-- CreateEnum
CREATE TYPE "GrantEffect" AS ENUM ('GRANT', 'REVOKE');

-- CreateEnum
CREATE TYPE "OwnerStatus" AS ENUM ('active', 'suspended');

-- CreateEnum
CREATE TYPE "SiteStatus" AS ENUM ('active', 'deactivated');

-- CreateEnum
CREATE TYPE "GuardStatus" AS ENUM ('active', 'deactivated');

-- CreateEnum
CREATE TYPE "SiteRole" AS ENUM ('guard', 'manager');

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('active', 'deactivated');

-- CreateEnum
CREATE TYPE "PricingRuleType" AS ENUM ('FLAT', 'HOURLY', 'TIERED');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "lastLoginAt" TIMESTAMPTZ(3),
ADD COLUMN     "passwordChangedAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "familyId" UUID NOT NULL,
    "issuedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "revokedReason" TEXT,
    "userAgent" TEXT,
    "ip" TEXT,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_permission_grants" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "permissionKey" TEXT NOT NULL,
    "effect" "GrantEffect" NOT NULL DEFAULT 'GRANT',
    "grantedById" UUID,
    "reason" TEXT,
    "expiresAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_permission_grants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parking_owners" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "status" "OwnerStatus" NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "parking_owners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parking_sites" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "address" VARCHAR(500),
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Phnom_Penh',
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "status" "SiteStatus" NOT NULL DEFAULT 'active',
    "settingsJson" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "parking_sites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "security_guards" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "status" "GuardStatus" NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "security_guards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "guard_site_assignments" (
    "id" UUID NOT NULL,
    "guardId" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "role" "SiteRole" NOT NULL DEFAULT 'guard',
    "status" "AssignmentStatus" NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "guard_site_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pricing_policies" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "ruleType" "PricingRuleType" NOT NULL,
    "configurationJson" JSONB NOT NULL,
    "effectiveFrom" TIMESTAMPTZ(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pricing_policies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_tokenHash_key" ON "refresh_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "refresh_tokens_userId_idx" ON "refresh_tokens"("userId");

-- CreateIndex
CREATE INDEX "refresh_tokens_familyId_idx" ON "refresh_tokens"("familyId");

-- CreateIndex
CREATE INDEX "user_permission_grants_userId_idx" ON "user_permission_grants"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "user_permission_grants_userId_permissionKey_key" ON "user_permission_grants"("userId", "permissionKey");

-- CreateIndex
CREATE UNIQUE INDEX "parking_owners_userId_key" ON "parking_owners"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "parking_sites_code_key" ON "parking_sites"("code");

-- CreateIndex
CREATE INDEX "parking_sites_ownerId_idx" ON "parking_sites"("ownerId");

-- CreateIndex
CREATE INDEX "parking_sites_status_idx" ON "parking_sites"("status");

-- CreateIndex
CREATE UNIQUE INDEX "security_guards_userId_key" ON "security_guards"("userId");

-- CreateIndex
CREATE INDEX "guard_site_assignments_siteId_idx" ON "guard_site_assignments"("siteId");

-- CreateIndex
CREATE UNIQUE INDEX "guard_site_assignments_guardId_siteId_key" ON "guard_site_assignments"("guardId", "siteId");

-- CreateIndex
CREATE INDEX "pricing_policies_siteId_effectiveFrom_idx" ON "pricing_policies"("siteId", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "pricing_policies_siteId_version_key" ON "pricing_policies"("siteId", "version");

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_permission_grants" ADD CONSTRAINT "user_permission_grants_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_permission_grants" ADD CONSTRAINT "user_permission_grants_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_permission_grants" ADD CONSTRAINT "user_permission_grants_permissionKey_fkey" FOREIGN KEY ("permissionKey") REFERENCES "permissions"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parking_owners" ADD CONSTRAINT "parking_owners_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parking_sites" ADD CONSTRAINT "parking_sites_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "parking_owners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_guards" ADD CONSTRAINT "security_guards_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guard_site_assignments" ADD CONSTRAINT "guard_site_assignments_guardId_fkey" FOREIGN KEY ("guardId") REFERENCES "security_guards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guard_site_assignments" ADD CONSTRAINT "guard_site_assignments_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "parking_sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pricing_policies" ADD CONSTRAINT "pricing_policies_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "parking_sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
