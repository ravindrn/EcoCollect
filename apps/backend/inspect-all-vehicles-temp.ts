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
        select: { id: true, driver: { select: { email: true } } },
      },
    },
    orderBy: { plateNumber: "asc" },
  });

  console.table(vehicles.map(v => ({
    plate: v.plateNumber,
    active: v.isActive,
    driver: v.driver?.email ?? null,
    area: v.area?.name ?? null,
    gps: v._count.locations,
    trips: v._count.trips,
    alerts: v._count.routeAlerts,
    schedules: v._count.collectionSchedules,
    activeTrips: v.trips.length,
  })));
} finally {
  await prisma.$disconnect();
}
