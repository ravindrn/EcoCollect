
import 'dotenv/config';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaPg } from '@prisma/adapter-pg';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL missing');
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log('\n========== VEHICLE DATABASE VERIFICATION ==========\n');

  // Get all vehicles with their GPS record count and latest location
  const vehicles = await prisma.vehicle.findMany({
    orderBy: {
      plateNumber: 'asc',
    },
    include: {
      _count: {
        select: {
          locations: true,
        },
      },
      locations: {
        orderBy: {
          recordedAt: 'desc',
        },
        take: 1,
      },
    },
  });

  const totalVehicles = await prisma.vehicle.count();
  const totalGpsRecords = await prisma.vehicleLocation.count();

  console.log(`Total Vehicles: ${totalVehicles}`);
  console.log(`Total GPS Records: ${totalGpsRecords}\n`);

  for (const vehicle of vehicles) {
    const latestLocation = vehicle.locations[0];

    console.log('----------------------------------------');
    console.log(`Vehicle: ${vehicle.name ?? 'Unnamed'}`);
    console.log(`Plate Number: ${vehicle.plateNumber}`);
    console.log(`Active: ${vehicle.isActive}`);
    console.log(`GPS Records: ${vehicle._count.locations}`);

    if (latestLocation) {
      console.log('Latest GPS Location:');
      console.log(`  Latitude: ${latestLocation.latitude}`);
      console.log(`  Longitude: ${latestLocation.longitude}`);
      console.log(`  Speed: ${latestLocation.speed ?? 'N/A'}`);
      console.log(`  Heading: ${latestLocation.heading ?? 'N/A'}`);
      console.log(`  Recorded At: ${latestLocation.recordedAt.toISOString()}`);
    } else {
      console.log('Latest GPS Location: No records found');
    }
  }

  console.log('\n========== VERIFICATION SUMMARY ==========');

  console.log(
    `Vehicle Count: ${totalVehicles === 5 ? 'PASS' : 'CHECK'} (${totalVehicles})`,
  );

  console.log(
    `GPS Record Count: ${totalGpsRecords === 150 ? 'PASS' : 'CHECK'} (${totalGpsRecords})`,
  );

  console.log(
    `Each Vehicle Has 30 GPS Records: ${
      vehicles.length === 5 &&
      vehicles.every((vehicle) => vehicle._count.locations === 30)
        ? 'PASS'
        : 'CHECK'
    }`,
  );

  console.log('\n===========================================\n');
}

main()
  .catch((error) => {
    console.error('Verification failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
