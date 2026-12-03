-- CreateTable
CREATE TABLE "route_stop_visits" (
    "id" UUID NOT NULL,
    "stop_id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "visited_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "visit_date" DATE NOT NULL,

    CONSTRAINT "route_stop_visits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "route_stop_visits_driver_id_visit_date_idx" ON "route_stop_visits"("driver_id", "visit_date");

-- CreateIndex
CREATE UNIQUE INDEX "route_stop_visits_stop_id_driver_id_visit_date_key" ON "route_stop_visits"("stop_id", "driver_id", "visit_date");

-- AddForeignKey
ALTER TABLE "route_stop_visits" ADD CONSTRAINT "route_stop_visits_stop_id_fkey" FOREIGN KEY ("stop_id") REFERENCES "route_stops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_stop_visits" ADD CONSTRAINT "route_stop_visits_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
