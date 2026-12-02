-- AlterTable
ALTER TABLE "collection_schedules" ADD COLUMN     "vehicle_id" UUID;

-- CreateIndex
CREATE INDEX "collection_schedules_vehicle_id_idx" ON "collection_schedules"("vehicle_id");

-- AddForeignKey
ALTER TABLE "collection_schedules" ADD CONSTRAINT "collection_schedules_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
