import "dotenv/config";
import { PrismaClient } from "./src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function main() {
  const vehicle = await prisma.vehicle.findFirst({
    where: { plateNumber: "WP-KA-1234" },
    select: {
      id: true,
      plateNumber: true,
      trips: {
        where: { endedAt: null },
        orderBy: { startedAt: "desc" },
        take: 1,
        select: { id: true, startedAt: true, endedAt: true },
      },
    },
  });

  console.log("VEHICLE AND ACTIVE TRIP:");
  console.log(JSON.stringify(vehicle, null, 2));

  if (vehicle?.trips[0]) {
    const locations = await prisma.vehicleLocation.findMany({
      where: {
        vehicleId: vehicle.id,
        recordedAt: { gte: vehicle.trips[0].startedAt },
      },
      orderBy: { recordedAt: "desc" },
      take: 5,
      select: { latitude: true, longitude: true, recordedAt: true },
    });

    console.log("GPS LOCATIONS AFTER TRIP START:");
    console.log(JSON.stringify(locations, null, 2));
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());
