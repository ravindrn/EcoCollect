import 'dotenv/config';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaPg } from '@prisma/adapter-pg';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL missing');

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

// 8 bins scattered across Bope-Poddala, assigned to routes
// Coordinates approximate landmarks from the route data
const BINS = [
  {
    binId: 'bin-001',
    name: 'Kalegana Junction Bin',
    areaName: 'Route A',
    latitude: 6.0375,
    longitude: 80.2215,
  },
  {
    binId: 'bin-002',
    name: 'Lendæwa Road Bin',
    areaName: 'Route A',
    latitude: 6.0392,
    longitude: 80.2248,
  },
  {
    binId: 'bin-003',
    name: 'Hapugala Junction Bin',
    areaName: 'Route C',
    latitude: 6.0521,
    longitude: 80.2178,
  },
  {
    binId: 'bin-004',
    name: 'Kithulampitiya Bin',
    areaName: 'Route C',
    latitude: 6.0603,
    longitude: 80.2295,
  },
  {
    binId: 'bin-005',
    name: 'Labuduwa Bin',
    areaName: 'Route E',
    latitude: 6.0468,
    longitude: 80.2103,
  },
  {
    binId: 'bin-006',
    name: 'Crystal City Bin',
    areaName: 'Route E',
    latitude: 6.0435,
    longitude: 80.2082,
  },
  {
    binId: 'bin-007',
    name: 'Poddala Junction Bin',
    areaName: 'Route D',
    latitude: 6.0334,
    longitude: 80.2335,
  },
  {
    binId: 'bin-008',
    name: 'Thotagoda Bin',
    areaName: 'Route D',
    latitude: 6.0278,
    longitude: 80.2308,
  },
];

async function main() {
  console.log('Seeding smart bins…');

  for (const bin of BINS) {
    const area = await prisma.area.findUnique({
      where: { name: bin.areaName },
    });

    if (!area) {
      console.warn(`  ⚠️  Area not found: ${bin.areaName} — skipping ${bin.binId}`);
      continue;
    }

    await prisma.smartBin.upsert({
      where: { binId: bin.binId },
      update: {
        name: bin.name,
        latitude: bin.latitude,
        longitude: bin.longitude,
        areaId: area.id,
      },
      create: {
        binId: bin.binId,
        name: bin.name,
        latitude: bin.latitude,
        longitude: bin.longitude,
        areaId: area.id,
      },
    });

    console.log(`  ✅ ${bin.binId} → ${bin.name} (${bin.areaName})`);
  }

  const count = await prisma.smartBin.count();
  console.log(`\n✅ Done. ${count} smart bins in database.`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });