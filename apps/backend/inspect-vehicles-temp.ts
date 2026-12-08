import "dotenv/config";
import { PrismaClient } from "./src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

try {
  const vehicles = await prisma.vehicle.findMany({
    where: {
      plateNumber: {
        in: ["RI 3117", "RI 3013", "RD 3041", "RD 0194", "RE 8365", "RI 4521", "WP-KA-1234"],
      },
    },
    include: {
      driver: { select: { email: true } },
      area: { select: { name: true } },
      trips: {
        where: { endedAt: null },
        include: {
          area: { select: { name: true } },
          driver: { select: { email: true } },
        },
      },
    },
    orderBy: { plateNumber: "asc" },
  });

  console.dir(vehicles.map(v => ({
    plateNumber: v.plateNumber,
    driver: v.driver?.email,
    area: v.area?.name,
    activeTrips: v.trips.map(t => ({
      tripId: t.id,
      driver: t.driver.email,
      area: t.area.name,
      startedAt: t.startedAt,
    })),
  })), { depth: null });
} finally {
  await prisma.$disconnect();
}
