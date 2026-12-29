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
  console.table(await prisma.area.findMany({
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  }));

  console.log("\n===== MEEPawala PLACES =====");
  console.table(await prisma.place.findMany({
    where: { name: { contains: "Meepawala", mode: "insensitive" } },
    select: {
      id: true,
      name: true,
      areaId: true,
      area: { select: { name: true } },
    },
  }));

  console.log("\n===== CITIZEN PROFILES =====");
  console.table(await prisma.citizenProfile.findMany({
    select: {
      user: { select: { email: true } },
      place: { select: { name: true } },
      area: { select: { id: true, name: true } },
    },
  }));

  console.log("\n===== DRIVER VEHICLES =====");
  console.dir(await prisma.vehicle.findMany({
    select: {
      id: true,
      plateNumber: true,
      driver: { select: { email: true } },
      area: { select: { id: true, name: true } },
      isActive: true,
    },
  }), { depth: null });

  console.log("\n===== RECENT TRIPS =====");
  console.dir(await prisma.vehicleTrip.findMany({
    orderBy: { startedAt: "desc" },
    take: 10,
    select: {
      id: true,
      startedAt: true,
      endedAt: true,
      area: { select: { id: true, name: true } },
      vehicle: { select: { plateNumber: true } },
      driver: { select: { email: true } },
    },
  }), { depth: null });
}

main()
  .catch(console.error)
  .finally(async () => prisma.$disconnect());
