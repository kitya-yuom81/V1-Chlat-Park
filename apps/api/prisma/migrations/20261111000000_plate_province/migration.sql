-- A plate is its province and its number: "1AB-2345" can exist in Phnom Penh
-- and in Siem Reap. Existing rows are Phnom Penh.

-- AlterTable
ALTER TABLE "motorcycles" ADD COLUMN "plateProvince" VARCHAR(4) NOT NULL DEFAULT 'PP';

-- AlterTable
ALTER TABLE "parking_sessions" ADD COLUMN "plateProvince" VARCHAR(4) NOT NULL DEFAULT 'PP';

-- DropIndex
DROP INDEX "motorcycles_plateIdNormalized_key";

-- CreateIndex
CREATE UNIQUE INDEX "motorcycles_plateProvince_plateIdNormalized_key" ON "motorcycles"("plateProvince", "plateIdNormalized");
