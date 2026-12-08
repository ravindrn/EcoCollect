import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL missing");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

const routeVehicles: Record<string, string> = {
  "Route A": "RI 3117",
  "Route B": "RI 3013",
  "Route C": "RD 3041",
  "Route D": "RD 0194",
  "Route E": "RE 8365",
};

async function main() {
  const areas = await prisma.area.findMany({
    where: { name: { in: Object.keys(routeVehicles) } },
    select: { id: true, name: true },
  });

  const vehicles = await prisma.vehicle.findMany({
    where: { plateNumber: { in: Object.values(routeVehicles) } },
    select: { id: true, plateNumber: true, areaId: true },
  });

  const schedules = await prisma.collectionSchedule.findMany({
    where: { areaId: { in: areas.map((a) => a.id) } },
    select: {
      id: true,
      areaId: true,
      dayOfWeek: true,
      vehicle: true,
      vehicleId: true,
    },
    orderBy: [{ areaId: "asc" }, { dayOfWeek: "asc" }],
  });

  const plans: { id: string; vehicleId: string; area: string; day: number; plate: string }[] = [];

  for (const area of areas) {
    const plate = routeVehicles[area.name];
    const vehicle = vehicles.find((v) => v.plateNumber === plate);

    if (!vehicle) throw new Error(`Vehicle not found: ${plate}`);
    if (vehicle.areaId !== area.id) throw new Error(`Area mismatch: ${plate}`);

    const areaSchedules = schedules.filter((s) => s.areaId === area.id);
    if (areaSchedules.length !== (area.name === "Route E" ? 6 : 5)) {
      throw new Error(`Unexpected schedule count for ${area.name}: ${areaSchedules.length}`);
    }

    for (const schedule of areaSchedules) {
      if (!schedule.vehicle?.startsWith(plate)) {
        throw new Error(`Vehicle text mismatch: ${area.name}, day ${schedule.dayOfWeek}, ${schedule.vehicle}`);
      }

      plans.push({
        id: schedule.id,
        vehicleId: vehicle.id,
        area: area.name,
        day: schedule.dayOfWeek,
        plate,
      });
    }
  }

  if (areas.length !== 5 || plans.length !== 26) {
    throw new Error(`Validation failed: areas=${areas.length}, schedules=${plans.length}`);
  }

  console.log("Validated schedule-to-vehicle links:");
  for (const plan of plans) {
    console.log(`${plan.area} | Day ${plan.day} | ${plan.plate} | ${plan.id}`);
  }

  if (process.argv.includes("--apply")) {
    await prisma.$transaction(
      plans.map((plan) =>
        prisma.collectionSchedule.update({
          where: { id: plan.id },
          data: { vehicleId: plan.vehicleId },
        })
      )
    );
    console.log(`\nSUCCESS: linked ${plans.length} collection schedules.`);
  } else {
    console.log(`\nDRY RUN: ${plans.length} records validated. Database unchanged.`);
    console.log("Run with --apply to save these links.");
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
