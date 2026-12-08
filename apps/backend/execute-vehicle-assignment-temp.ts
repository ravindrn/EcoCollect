
import "dotenv/config";
import { PrismaClient } from "./src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is not set");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

const EXPECTED_WP = [
  { plate: "WP-KA-1234", driver: "driver@ecocollect.local", area: "Route A", gps: 30, trips: 1 },
  { plate: "WP-KA-1235", driver: "driver.c@ecocollect.local", area: "Route C", gps: 30, trips: 0 },
  { plate: "WP-KA-1236", driver: "driver.d@ecocollect.local", area: "Route D", gps: 30, trips: 0 },
  { plate: "WP-KA-1237", driver: "driver.e@ecocollect.local", area: "Route E", gps: 30, trips: 0 },
  { plate: "WP-KA-5678", driver: "driver.b@ecocollect.local", area: "Route B", gps: 30, trips: 0 },
];

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`SAFETY CHECK FAILED: ${message}`);
}

async function main() {
  const result = await prisma.$transaction(
    async (tx) => {
      // 1. Load and verify the expected driver accounts and areas.
      const [mainDriver, routeADriver, routeA, demoArea] = await Promise.all([
        tx.user.findUnique({ where: { email: "driver@ecocollect.local" } }),
        tx.user.findUnique({ where: { email: "driver.a@ecocollect.local" } }),
        tx.area.findUnique({ where: { name: "Route A" } }),
        tx.area.findUnique({ where: { name: "Bope-Poddala" } }),
      ]);

      assert(mainDriver && mainDriver.role === "DRIVER" && mainDriver.isActive, "Main driver account missing/inactive");
      assert(routeADriver && routeADriver.role === "DRIVER" && routeADriver.isActive, "Route A driver account missing/inactive");
      assert(routeA, "Route A area missing");
      assert(demoArea, "Bope-Poddala area missing");

      // 2. Load every vehicle and its dependencies.
      const vehicles = await tx.vehicle.findMany({
        include: {
          driver: { select: { email: true } },
          area: { select: { name: true } },
          _count: {
            select: {
              locations: true,
              trips: true,
              routeAlerts: true,
              collectionSchedules: true,
            },
          },
          trips: {
            where: { endedAt: null },
            select: { id: true },
          },
        },
      });

      assert(vehicles.length === 11, `Expected 11 vehicles; found ${vehicles.length}`);

      const byPlate = new Map(vehicles.map((v) => [v.plateNumber, v]));

      // 3. Verify all five WP vehicles exactly.
      const wpVehicles = EXPECTED_WP.map((expected) => {
        const vehicle = byPlate.get(expected.plate);
        assert(vehicle, `Missing vehicle ${expected.plate}`);
        assert(vehicle.isActive, `${expected.plate} is already inactive`);
        assert(vehicle.driver?.email === expected.driver, `${expected.plate} driver mismatch`);
        assert(vehicle.area?.name === expected.area, `${expected.plate} area mismatch`);
        assert(vehicle._count.locations === expected.gps, `${expected.plate} GPS count mismatch`);
        assert(vehicle._count.trips === expected.trips, `${expected.plate} trip count mismatch`);
        assert(vehicle._count.routeAlerts === 0, `${expected.plate} has unexpected alerts`);
        assert(vehicle._count.collectionSchedules === 0, `${expected.plate} has unexpected schedules`);
        return vehicle;
      });

      // 4. Verify RI 3117 and its existing history/schedules.
      const target = byPlate.get("RI 3117");
      assert(target, "RI 3117 missing");
      assert(target.isActive, "RI 3117 is inactive");
      assert(target.driver?.email === "driver.a@ecocollect.local", "RI 3117 current driver mismatch");
      assert(target.area?.name === "Route A", "RI 3117 is not assigned to Route A");
      assert(target._count.locations === 0, "RI 3117 unexpectedly has GPS history");
      assert(target._count.trips === 0, "RI 3117 unexpectedly has trip history");
      assert(target._count.collectionSchedules === 5, "RI 3117 should have 5 schedules");

      // 5. Verify demo vehicle RI 4521.
      const demo = byPlate.get("RI 4521");
      assert(demo, "RI 4521 missing");
      assert(demo.isActive, "RI 4521 is already inactive");
      assert(demo.driver?.email === "driver@ecocollect.local", "RI 4521 driver mismatch");
      assert(demo.area?.name === "Bope-Poddala", "RI 4521 area mismatch");
      assert(demo._count.locations === 0, "RI 4521 unexpectedly has GPS history");
      assert(demo._count.trips === 0, "RI 4521 unexpectedly has trip history");
      assert(demo._count.collectionSchedules === 0, "RI 4521 unexpectedly has schedules");

      // 6. Verify the exact active trip that must be closed.
      const tripId = "dea716c9-4b31-49d0-8c9a-ea5d18e40f5d";
      const activeTrip = await tx.vehicleTrip.findUnique({
        where: { id: tripId },
      });

      const oldVehicle = byPlate.get("WP-KA-1234")!;
      assert(activeTrip, "Expected WP-KA-1234 trip missing");
      assert(activeTrip.endedAt === null, "Expected trip is already closed");
      assert(activeTrip.vehicleId === oldVehicle.id, "Trip vehicle mismatch");
      assert(activeTrip.driverId === mainDriver.id, "Trip driver mismatch");
      assert(activeTrip.areaId === routeA.id, "Trip area mismatch");

      const activeWpTrips = await tx.vehicleTrip.findMany({
        where: {
          vehicleId: { in: wpVehicles.map((v) => v.id) },
          endedAt: null,
        },
      });
      assert(activeWpTrips.length === 1 && activeWpTrips[0]!.id === tripId,
        "Unexpected active trip found on WP vehicles");

      // 7. Close the old active trip. Keep its vehicle and history unchanged.
      const closed = await tx.vehicleTrip.updateMany({
        where: {
          id: tripId,
          endedAt: null,
          vehicleId: oldVehicle.id,
          driverId: mainDriver.id,
          areaId: routeA.id,
        },
        data: { endedAt: new Date() },
      });
      assert(closed.count === 1, "Could not close exactly one old trip");

      // 8. Reassign RI 3117 to the main driver.
      const reassigned = await tx.vehicle.updateMany({
        where: {
          id: target.id,
          isActive: true,
          driverId: routeADriver.id,
          areaId: routeA.id,
        },
        data: { driverId: mainDriver.id },
      });
      assert(reassigned.count === 1, "Could not reassign RI 3117 exactly once");

      // 9. Soft-retire all five WP vehicles. Do not delete them.
      for (const vehicle of wpVehicles) {
        const updated = await tx.vehicle.updateMany({
          where: {
            id: vehicle.id,
            isActive: true,
            driverId: vehicle.driverId,
            areaId: vehicle.areaId,
          },
          data: {
            isActive: false,
            driverId: null,
          },
        });
        assert(updated.count === 1, `Could not retire ${vehicle.plateNumber}`);
      }

      // 10. Soft-retire RI 4521.
      const retiredDemo = await tx.vehicle.updateMany({
        where: {
          id: demo.id,
          isActive: true,
          driverId: mainDriver.id,
          areaId: demoArea.id,
        },
        data: {
          isActive: false,
          driverId: null,
        },
      });
      assert(retiredDemo.count === 1, "Could not retire RI 4521");

      // 11. Verify the final state before committing.
      const finalVehicles = await tx.vehicle.findMany({
        where: {
          plateNumber: {
            in: [
              "RI 3117",
              "RI 4521",
              ...EXPECTED_WP.map((v) => v.plate),
            ],
          },
        },
        include: {
          driver: { select: { email: true } },
          area: { select: { name: true } },
          _count: {
            select: {
              locations: true,
              trips: true,
              collectionSchedules: true,
            },
          },
          trips: { where: { endedAt: null }, select: { id: true } },
        },
      });

      assert(finalVehicles.length === 7, "Final vehicle verification count mismatch");

      const finalByPlate = new Map(finalVehicles.map((v) => [v.plateNumber, v]));
      const finalTarget = finalByPlate.get("RI 3117")!;
      assert(finalTarget.isActive, "RI 3117 is not active after reassignment");
      assert(finalTarget.driver?.email === "driver@ecocollect.local", "RI 3117 driver verification failed");
      assert(finalTarget.area?.name === "Route A", "RI 3117 area changed unexpectedly");
      assert(finalTarget._count.collectionSchedules === 5, "RI 3117 schedules changed");

      const finalDemo = finalByPlate.get("RI 4521")!;
      assert(!finalDemo.isActive && finalDemo.driver === null, "RI 4521 retirement verification failed");
      assert(finalDemo.area?.name === "Bope-Poddala", "RI 4521 area was not preserved");

      for (const expected of EXPECTED_WP) {
        const v = finalByPlate.get(expected.plate)!;
        assert(!v.isActive && v.driver === null, `${expected.plate} retirement verification failed`);
        assert(v.area?.name === expected.area, `${expected.plate} area was not preserved`);
        assert(v._count.locations === expected.gps, `${expected.plate} GPS history changed`);
        assert(v._count.trips === expected.trips, `${expected.plate} trip history changed`);
        assert(v.trips.length === 0, `${expected.plate} still has an active trip`);
      }

      return {
        closedTripId: tripId,
        reassignedVehicle: "RI 3117",
        newDriver: "driver@ecocollect.local",
        retiredVehicles: ["RI 4521", ...EXPECTED_WP.map((v) => v.plate)],
        historyPreserved: true,
      };
    },
    { isolationLevel: "Serializable" },
  );

  console.log("\nVEHICLE ASSIGNMENT TRANSACTION COMMITTED");
  console.log(JSON.stringify(result, null, 2));
}

main()
  .catch((error) => {
    console.error("\nTRANSACTION FAILED — changes rolled back if transaction had started.");
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
