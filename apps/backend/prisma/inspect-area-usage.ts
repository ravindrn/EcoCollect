import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL!,
  }),
});

async function main() {
  const results = await prisma.$queryRaw`
    SELECT
      a.id,
      a.name,
      (SELECT COUNT(*) FROM citizen_profiles cp
       WHERE cp.area_id = a.id) AS citizen_count,
      (SELECT COUNT(*) FROM places p
       WHERE p.area_id = a.id) AS place_count,
      (SELECT COUNT(*) FROM collection_schedules cs
       WHERE cs.area_id = a.id) AS schedule_count
    FROM areas a
    ORDER BY a.name;
  `;

  console.log("\n===== AREA USAGE =====");
  console.table(results);

  console.log("\n===== VEHICLE LOCATION COUNTS =====");
  const locations = await prisma.$queryRaw`
    SELECT v.plate_number, COUNT(vl.vehicle_id) AS location_count
    FROM vehicles v
    LEFT JOIN vehicle_locations vl ON vl.vehicle_id = v.id
    GROUP BY v.id, v.plate_number
    ORDER BY v.plate_number;
  `;
  console.table(locations);
}

main()
  .catch(console.error)
  .finally(async () => {
    await prisma.$disconnect();
  });