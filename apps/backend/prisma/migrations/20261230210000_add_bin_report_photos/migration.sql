-- Photos are private PostgreSQL bytea records, never in public static uploads.
BEGIN;
CREATE TABLE "bin_report_photos" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "content" BYTEA NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "bin_report_photos_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "bin_report_photos_position_check" CHECK ("position" BETWEEN 0 AND 2),
    CONSTRAINT "bin_report_photos_dimensions_check" CHECK (
      "width" BETWEEN 1 AND 1024 AND "height" BETWEEN 1 AND 1024
    ),
    CONSTRAINT "bin_report_photos_size_check" CHECK (
      "byte_size" BETWEEN 1 AND 5242880 AND "byte_size" = octet_length("content")
    )
);
CREATE UNIQUE INDEX "bin_report_photos_report_id_position_key" ON "bin_report_photos"("report_id", "position");
ALTER TABLE "bin_report_photos" ADD CONSTRAINT "bin_report_photos_report_id_fkey"
  FOREIGN KEY ("report_id") REFERENCES "bin_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
COMMIT;
