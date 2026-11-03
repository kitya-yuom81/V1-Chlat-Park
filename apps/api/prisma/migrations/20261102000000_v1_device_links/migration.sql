-- AlterTable
ALTER TABLE "motorcycle_riders" ADD COLUMN     "smartPassIssuedAt" TIMESTAMPTZ(3),
ADD COLUMN     "smartPassVersion" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "device_links" (
    "id" UUID NOT NULL,
    "userId" UUID,
    "deviceTokenHash" TEXT NOT NULL,
    "pollTokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "approvedByGuardId" UUID,
    "approvedAtSiteId" UUID,
    "approvedAt" TIMESTAMPTZ(3),
    "consumedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "device_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "device_links_deviceTokenHash_key" ON "device_links"("deviceTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "device_links_pollTokenHash_key" ON "device_links"("pollTokenHash");

-- CreateIndex
CREATE INDEX "device_links_userId_idx" ON "device_links"("userId");

-- CreateIndex
CREATE INDEX "device_links_expiresAt_idx" ON "device_links"("expiresAt");

-- AddForeignKey
ALTER TABLE "device_links" ADD CONSTRAINT "device_links_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
