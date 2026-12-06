-- CreateTable
CREATE TABLE "vehicle_trips" (
    "id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "area_id" UUID NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMP(3),

    CONSTRAINT "vehicle_trips_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vehicle_trips_vehicle_id_ended_at_idx" ON "vehicle_trips"("vehicle_id", "ended_at");

-- CreateIndex
CREATE INDEX "vehicle_trips_driver_id_started_at_idx" ON "vehicle_trips"("driver_id", "started_at");

-- CreateIndex
CREATE INDEX "vehicle_trips_area_id_ended_at_idx" ON "vehicle_trips"("area_id", "ended_at");

-- AddForeignKey
ALTER TABLE "vehicle_trips" ADD CONSTRAINT "vehicle_trips_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_trips" ADD CONSTRAINT "vehicle_trips_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_trips" ADD CONSTRAINT "vehicle_trips_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
