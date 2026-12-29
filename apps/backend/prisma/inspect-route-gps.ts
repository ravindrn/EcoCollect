import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL!,
  }),
});

async function main() {
  const vehicles = await prisma.vehicle.findMany({
    where: { plateNumber: { in: ["RD 0194", "RE 8365"] } },
    select: { id: true, plateNumber: true },
  });

  for (const vehicle of vehicles) {
    console.log(`\n===== ${vehicle.plateNumber} =====`);

    const locations = await prisma.vehicleLocation.findMany({
      where: { vehicleId: vehicle.id },
      orderBy: { recordedAt: "desc" },
      take: 5,
      select: {
        latitude: true,
        longitude: true,
        recordedAt: true,
      },
    });

    console.table(locations);
  }
}

main()
  .catch(console.error)
  .finally(async () => prisma.$disconnect());
