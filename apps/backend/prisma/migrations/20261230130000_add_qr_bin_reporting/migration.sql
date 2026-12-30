-- Additive migration. No existing tables/data are removed or rewritten.
BEGIN;
CREATE TYPE "BinWasteType" AS ENUM ('GENERAL', 'DEGRADABLE', 'NON_DEGRADABLE', 'RECYCLABLE');
CREATE TYPE "BinIssueType" AS ENUM ('OVERFLOWING', 'DAMAGED', 'SCATTERED_WASTE', 'MISSED_COLLECTION', 'MISSING', 'OTHER');

CREATE TABLE "waste_bins" (
    "id" UUID NOT NULL,
    "public_id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "area_id" UUID NOT NULL,
    "place_id" UUID,
    "landmark" VARCHAR(160) NOT NULL,
    "waste_type" "BinWasteType" NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "waste_bins_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "waste_bins_coordinates_check" CHECK (
      ("latitude" IS NULL AND "longitude" IS NULL) OR
      ("latitude" IS NOT NULL AND "longitude" IS NOT NULL AND "latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180)
    )
);

CREATE TABLE "bin_reports" (
    "id" UUID NOT NULL,
    "bin_id" UUID NOT NULL,
    "issue_type" "BinIssueType" NOT NULL,
    "description" VARCHAR(1000),
    "status" "ComplaintStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "resolved_at" TIMESTAMP(3),
    CONSTRAINT "bin_reports_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "bin_report_history" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "previous_status" "ComplaintStatus",
    "new_status" "ComplaintStatus" NOT NULL,
    "changed_by" UUID,
    "remarks" VARCHAR(500),
    "changed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "bin_report_history_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "waste_bins_public_id_key" ON "waste_bins"("public_id");
CREATE UNIQUE INDEX "waste_bins_code_key" ON "waste_bins"("code");
CREATE INDEX "waste_bins_area_id_is_active_idx" ON "waste_bins"("area_id", "is_active");
CREATE INDEX "waste_bins_place_id_idx" ON "waste_bins"("place_id");
CREATE INDEX "bin_reports_bin_id_created_at_idx" ON "bin_reports"("bin_id", "created_at");
CREATE INDEX "bin_reports_status_created_at_idx" ON "bin_reports"("status", "created_at");
CREATE INDEX "bin_report_history_report_id_changed_at_idx" ON "bin_report_history"("report_id", "changed_at");
CREATE INDEX "bin_report_history_changed_by_idx" ON "bin_report_history"("changed_by");

ALTER TABLE "waste_bins" ADD CONSTRAINT "waste_bins_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "waste_bins" ADD CONSTRAINT "waste_bins_place_id_fkey" FOREIGN KEY ("place_id") REFERENCES "places"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bin_reports" ADD CONSTRAINT "bin_reports_bin_id_fkey" FOREIGN KEY ("bin_id") REFERENCES "waste_bins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bin_report_history" ADD CONSTRAINT "bin_report_history_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "bin_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bin_report_history" ADD CONSTRAINT "bin_report_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
