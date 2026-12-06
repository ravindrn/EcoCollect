
import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
});

const prisma = new PrismaClient({ adapter });

async function main() {
  console.log("\n===== DATABASE COLUMNS =====");

  const columns = await prisma.$queryRaw`
    SELECT table_name, column_name, data_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name IN (
        'vehicles',
        'complaints',
        'collection_schedules',
        'places'
      )
    ORDER BY table_name, ordinal_position
  `;
  console.table(columns);

  console.log("\n===== COMPLAINT DATA =====");

  const complaintColumns = await prisma.$queryRaw`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'complaints'
  `;

  const hasReporterId = complaintColumns.some(
    (column: { column_name: string }) =>
      column.column_name === "reporter_id"
  );

  if (hasReporterId) {
    const data = await prisma.$queryRaw`
      SELECT
        COUNT(*)::int AS total,
        COUNT(reporter_id)::int AS reporter_id_records
      FROM complaints
    `;
    console.table(data);
  } else {
    console.log("reporter_id column does not exist.");
  }

  console.log("\n===== MIGRATION HISTORY =====");

  const migrations = await prisma.$queryRaw`
    SELECT migration_name, finished_at, rolled_back_at
    FROM "_prisma_migrations"
    ORDER BY started_at
  `;
  console.table(migrations);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());


  console.log("\n===== AREAS TABLE COLUMNS =====");

  const areaColumns = await prisma.$queryRaw`
    SELECT column_name, data_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'areas'
    ORDER BY ordinal_position
  `;
  console.table(areaColumns);

  console.log("\n===== VEHICLES INDEXES =====");

  const vehicleIndexes = await prisma.$queryRaw`
    SELECT indexname, indexdef
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'vehicles'
  `;
  console.table(vehicleIndexes);

  console.log("\n===== EXISTING MIGRATION TABLES =====");

  const tables = await prisma.$queryRaw`
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
    ORDER BY tablename
  `;
  console.table(tables);