
import 'dotenv/config';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaPg } from '@prisma/adapter-pg';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL missing');

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

// Bope-Poddala area — around 6.9, 79.9
const BASE_LAT = 6.9;
const BASE_LNG = 79.9;

function jitter(base: number, delta: number) {
  return base + (Math.random() - 0.5) * delta;
}

async function main() {
  console.log('Seeding vehicles and GPS history…');

  // Upsert vehicle 1
  const v1 = await prisma.vehicle.upsert({
    where: { plateNumber: 'WP-KA-1234' },
    update: { isActive: true },
    create: {
      plateNumber: 'WP-KA-1234',
      name: 'Truck 1 — Bope',
      isActive: true,
    },
  });

  // Upsert vehicle 2
  const v2 = await prisma.vehicle.upsert({
    where: { plateNumber: 'WP-KA-5678' },
    update: { isActive: true },
    create: {
      plateNumber: 'WP-KA-5678',
      name: 'Truck 2 — Poddala',
      isActive: true,
    },
  });

  // Upsert vehicle 3
  const v3 = await prisma.vehicle.upsert({
    where: { plateNumber: 'WP-KA-1235' },
    update: { isActive: true },
    create: {
      plateNumber: 'WP-KA-1235',
      name: 'Truck 3',
      isActive: true,
    },
  });

  // Upsert vehicle 4
  const v4 = await prisma.vehicle.upsert({
    where: { plateNumber: 'WP-KA-1236' },
    update: { isActive: true },
    create: {
      plateNumber: 'WP-KA-1236',
      name: 'Truck 4',
      isActive: true,
    },
  });

  // Upsert vehicle 5
  const v5 = await prisma.vehicle.upsert({
    where: { plateNumber: 'WP-KA-1237' },
    update: { isActive: true },
    create: {
      plateNumber: 'WP-KA-1237',
      name: 'Truck 5',
      isActive: true,
    },
  });

  // Delete existing history for a clean re-run
  await prisma.vehicleLocation.deleteMany({
    where: {
      vehicleId: {
        in: [v1.id, v2.id, v3.id, v4.id, v5.id],
      },
    },
  });

  const now = Date.now();
  const stepMs = 30 * 1000; // 30 seconds between points
  const pointsPerVehicle = 30; // 15 minutes

  // Simulate v1: a loop of ~30 points around base
  for (let i = 0; i < pointsPerVehicle; i++) {
    const t = now - (pointsPerVehicle - i) * stepMs;
    const angle = (i / pointsPerVehicle) * Math.PI * 2;
    const radiusLat = 0.005;
    const radiusLng = 0.005;

    await prisma.vehicleLocation.create({
      data: {
        vehicleId: v1.id,
        latitude: BASE_LAT + Math.sin(angle) * radiusLat,
        longitude: BASE_LNG + Math.cos(angle) * radiusLng,
        speed: 20 + Math.random() * 15,
        heading: (angle * 180) / Math.PI,
        recordedAt: new Date(t),
      },
    });
  }

  // Simulate v2: linear-ish path
  for (let i = 0; i < pointsPerVehicle; i++) {
    const t = now - (pointsPerVehicle - i) * stepMs;

    await prisma.vehicleLocation.create({
      data: {
        vehicleId: v2.id,
        latitude: BASE_LAT + 0.01 + i * 0.0002 + jitter(0, 0.0003),
        longitude: BASE_LNG + 0.01 + i * 0.0002 + jitter(0, 0.0003),
        speed: 25 + Math.random() * 15,
        heading: 45,
        recordedAt: new Date(t),
      },
    });
  }

  // Simulate v3: circular path in another area
  for (let i = 0; i < pointsPerVehicle; i++) {
    const t = now - (pointsPerVehicle - i) * stepMs;
    const angle = (i / pointsPerVehicle) * Math.PI * 2;

    await prisma.vehicleLocation.create({
      data: {
        vehicleId: v3.id,
        latitude:
          BASE_LAT + 0.02 + Math.sin(angle) * 0.004,
        longitude:
          BASE_LNG + 0.005 + Math.cos(angle) * 0.004,
        speed: 18 + Math.random() * 12,
        heading: (angle * 180) / Math.PI,
        recordedAt: new Date(t),
      },
    });
  }

  // Simulate v4: linear-ish path
  for (let i = 0; i < pointsPerVehicle; i++) {
    const t = now - (pointsPerVehicle - i) * stepMs;

    await prisma.vehicleLocation.create({
      data: {
        vehicleId: v4.id,
        latitude:
          BASE_LAT - 0.01 + i * 0.00015 + jitter(0, 0.0003),
        longitude:
          BASE_LNG + 0.015 + i * 0.00015 + jitter(0, 0.0003),
        speed: 15 + Math.random() * 15,
        heading: 180,
        recordedAt: new Date(t),
      },
    });
  }

  // Simulate v5: linear-ish path
  for (let i = 0; i < pointsPerVehicle; i++) {
    const t = now - (pointsPerVehicle - i) * stepMs;

    await prisma.vehicleLocation.create({
      data: {
        vehicleId: v5.id,
        latitude:
          BASE_LAT + 0.015 + i * 0.00015 + jitter(0, 0.0003),
        longitude:
          BASE_LNG - 0.01 + i * 0.00015 + jitter(0, 0.0003),
        speed: 20 + Math.random() * 10,
        heading: 270,
        recordedAt: new Date(t),
      },
    });
  }

  console.log('✅ Seeded:');
  console.log(`  ${v1.plateNumber} — ${pointsPerVehicle} points`);
  console.log(`  ${v2.plateNumber} — ${pointsPerVehicle} points`);
  console.log(`  ${v3.plateNumber} — ${pointsPerVehicle} points`);
  console.log(`  ${v4.plateNumber} — ${pointsPerVehicle} points`);
  console.log(`  ${v5.plateNumber} — ${pointsPerVehicle} points`);

  console.log(
    `Total GPS locations: ${pointsPerVehicle * 5}`,
  );
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
