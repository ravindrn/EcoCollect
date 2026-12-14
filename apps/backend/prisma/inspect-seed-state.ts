import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL!,
  }),
});

async function main() {
  console.log("\n===== AREAS =====");
  console.table(
    await prisma.area.findMany({
      select: { id: true, name: true },
    }),
  );

  console.log("\n===== VEHICLES =====");
  console.table(
    await prisma.vehicle.findMany({
      select: {
        id: true,
        plateNumber: true,
        name: true,
        driverId: true,
        areaId: true,
        isActive: true,
      },
    }),
  );

  console.log("\n===== COLLECTION SCHEDULES =====");
  console.table(
    await prisma.collectionSchedule.findMany({
      select: {
        areaId: true,
        dayOfWeek: true,
        vehicle: true,
        vehicleId: true,
      },
    }),
  );

  console.log("\n===== DRIVERS =====");
  console.table(
    await prisma.user.findMany({
      where: { role: "DRIVER" },
      select: {
        id: true,
        email: true,
        isActive: true,
      },
    }),
  );

  console.log("\n===== PLACES (FIRST 20) =====");
  console.table(
    await prisma.place.findMany({
      select: {
        id: true,
        name: true,
        areaId: true,
        latitude: true,
        longitude: true,
        locationStatus: true,
      },
      take: 20,
    }),
  );

  console.log("\n===== ROUTE SCHEDULES & STOPS =====");
  console.dir(
    await prisma.routeSchedule.findMany({
      select: {
        id: true,
        areaId: true,
        dayOfWeek: true,
        startTime: true,
        stops: {
          orderBy: { order: "asc" },
          select: {
            order: true,
            place: {
              select: {
                id: true,
                name: true,
                latitude: true,
                longitude: true,
                locationStatus: true,
              },
            },
          },
        },
      },
    }),
    { depth: null },
  );
}

main()
  .catch(console.error)
  .finally(async () => {
    await prisma.$disconnect();
  });
