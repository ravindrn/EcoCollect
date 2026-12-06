import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL!,
  }),
});

async function main() {
  console.log("\n===== GPS TABLE COLUMNS =====");

  const columns = await prisma.$queryRaw`
    SELECT column_name, data_type
    FROM information_schema.columns
    WHERE table_name = 'vehicle_locations'
      AND table_schema = 'public'
    ORDER BY ordinal_position;
  `;

  console.table(columns);

  console.log("\n===== GPS SAMPLE RECORDS =====");

  const records = await prisma.$queryRaw`
    SELECT *
    FROM vehicle_locations
    LIMIT 10;
  `;

  console.dir(records, { depth: null });
}

main()
  .catch(console.error)
  .finally(async () => {
    await prisma.$disconnect();
  });