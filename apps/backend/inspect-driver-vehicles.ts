import "dotenv/config";
import { PrismaClient } from "./src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL!,
  }),
});

async function main() {
  const vehicles = await prisma.vehicle.findMany({
    where: {
      driver: { email: "driver@ecocollect.local" },
      isActive: true,
    },
    select: {
      id: true,
      plateNumber: true,
      name: true,
      area: { select: { name: true } },
      driver: { select: { email: true } },
    },
  });

  console.log(JSON.stringify(vehicles, null, 2));
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
