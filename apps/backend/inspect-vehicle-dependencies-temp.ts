import "dotenv/config";
import { PrismaClient } from "./src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

try {
  const vehicles = await prisma.vehicle.findMany({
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
        select: { id: true, driverId: true, areaId: true, startedAt: true },
      },
      collectionSchedules: {
        select: { id: true, dayOfWeek: true, area: { select: { name: true } } },
      },
    },
    orderBy: { plateNumber: "asc" },
  });

  console.dir(vehicles.map(v => ({
    plate: v.plateNumber,
    active: v.isActive,
    driver: v.driver?.email,
    area: v.area?.name,
    counts: v._count,
    activeTrips: v.trips,
    schedules: v.collectionSchedules,
  })), { depth: null });

  const driverA = await prisma.user.findUnique({
    where: { email: "driver.a@ecocollect.local" },
    select: {
      id: true,
      email: true,
      trips: { select: { id: true, endedAt: true } },
      stopVisits: { select: { id: true } },
    },
  });

  console.log("\n--- DRIVER A HISTORY ---");
  console.dir(driverA, { depth: null });
} finally {
  await prisma.$disconnect();
}

