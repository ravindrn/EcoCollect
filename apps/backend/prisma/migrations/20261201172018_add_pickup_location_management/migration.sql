-- CreateEnum
CREATE TYPE "LocationStatus" AS ENUM ('PENDING', 'VERIFIED');

-- CreateEnum
CREATE TYPE "LocationSource" AS ENUM ('GEOCODING', 'MAP_PIN', 'MANUAL');

-- AlterTable
ALTER TABLE "places" ADD COLUMN     "address" TEXT,
ADD COLUMN     "location_source" "LocationSource",
ADD COLUMN     "location_status" "LocationStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "verified_at" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "places_location_status_idx" ON "places"("location_status");
