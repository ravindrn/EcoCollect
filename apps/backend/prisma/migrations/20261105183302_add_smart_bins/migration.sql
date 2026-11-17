-- CreateTable
CREATE TABLE "smart_bins" (
    "id" UUID NOT NULL,
    "bin_id" TEXT NOT NULL,
    "name" TEXT,
    "area_id" UUID,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "fill_level" INTEGER NOT NULL DEFAULT 0,
    "weight_kg" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "max_weight_kg" DOUBLE PRECISION NOT NULL DEFAULT 30,
    "status" TEXT NOT NULL DEFAULT 'OK',
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "smart_bins_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "smart_bins_bin_id_key" ON "smart_bins"("bin_id");

-- CreateIndex
CREATE INDEX "smart_bins_status_idx" ON "smart_bins"("status");

-- CreateIndex
CREATE INDEX "smart_bins_last_seen_at_idx" ON "smart_bins"("last_seen_at");

-- AddForeignKey
ALTER TABLE "smart_bins" ADD CONSTRAINT "smart_bins_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
