/**
 * Stage 1A seed:
 *  1. Backfill lat/lng on places that don't have coordinates.
 *  2. Create 5 driver accounts (one per route).
 *  3. Create 5 vehicles (matching the seed's plates).
 *  4. Populate CollectionSchedule rows for citizens.
 *
 * Idempotent — safe to re-run.
 *
 * Usage: npx tsx prisma/seed-stage1a.ts
 */
import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "../src/lib/password.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL missing");

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

// Per-route approximate centroids (Bope-Poddala / Galle area)
const ROUTE_CENTROIDS: Record<string, { lat: number; lng: number }> = {
  "Route A": { lat: 6.0436, lng: 80.2188 },
  "Route B": { lat: 6.0351, lng: 80.2148 },
  "Route C": { lat: 6.0534, lng: 80.2251 },
  "Route D": { lat: 6.0277, lng: 80.2162 },
  "Route E": { lat: 6.0632, lng: 80.2031 },
};

// Driver accounts per route
const ROUTE_DRIVERS: Record<
  string,
  { email: string; password: string; fullName: string; plate: string; vehicleName: string }
> = {
  "Route A": {
    email: "driver.a@ecocollect.local",
    password: "DriverA123!",
    fullName: "Mr. Sujith",
    plate: "RI 3117",
    vehicleName: "Tractor A",
  },
  "Route B": {
    email: "driver.b@ecocollect.local",
    password: "DriverB123!",
    fullName: "Mr. U.G. Lahiru Prabhath",
    plate: "RI 3013",
    vehicleName: "Tractor B",
  },
  "Route C": {
    email: "driver.c@ecocollect.local",
    password: "DriverC123!",
    fullName: "Mr. K.K. Tharaka",
    plate: "RD 3041",
    vehicleName: "Tractor C",
  },
  "Route D": {
    email: "driver.d@ecocollect.local",
    password: "DriverD123!",
    fullName: "Mr. K.H.C. Hemanna",
    plate: "RD 0194",
    vehicleName: "Tractor D",
  },
  "Route E": {
    email: "driver.e@ecocollect.local",
    password: "DriverE123!",
    fullName: "Mr. H.G. Vipula Suranga",
    plate: "RE 8365",
    vehicleName: "Tractor E",
  },
};

// Day patterns from your original seed
const ROUTE_DAYS: Record<string, number[]> = {
  "Route A": [1, 2, 3, 4, 5],
  "Route B": [1, 2, 3, 4, 5],
  "Route C": [1, 2, 3, 4, 5],
  "Route D": [1, 2, 3, 4, 5],
  "Route E": [1, 2, 3, 4, 5, 6],
};

async function main() {
  console.log("=== Stage 1A seed ===\n");

  // --------------------------------------------------------------------
  // Step 1: Backfill coordinates on places without them
  // --------------------------------------------------------------------
  const areas = await prisma.area.findMany();
  const areaById = new Map(areas.map((a) => [a.id, a]));

  const placesMissingCoords = await prisma.place.findMany({
    where: { OR: [{ latitude: null }, { longitude: null }] },
  });

  console.log(`Step 1: Backfilling ${placesMissingCoords.length} place coordinates…`);

  let coordFixed = 0;
  for (const place of placesMissingCoords) {
    const area = areaById.get(place.areaId);
    const centroid = ROUTE_CENTROIDS[area?.name ?? ""] ?? { lat: 6.04, lng: 80.22 };

    // Deterministic small offset per place name so stops spread on the map
    const seed = hashString(place.name);
    const latOffset = ((seed % 100) - 50) / 1000; // ±0.05 deg (~±5 km)
    const lngOffset = (((seed >> 8) % 100) - 50) / 1000;

    await prisma.place.update({
      where: { id: place.id },
      data: {
        latitude: centroid.lat + latOffset,
        longitude: centroid.lng + lngOffset,
      },
    });
    coordFixed++;
  }
  console.log(`  ✅ Updated ${coordFixed} places\n`);

  // --------------------------------------------------------------------
  // Step 2: Create 5 driver accounts
  // --------------------------------------------------------------------
  console.log("Step 2: Creating 5 driver accounts…");
  for (const [routeName, driver] of Object.entries(ROUTE_DRIVERS)) {
    const passwordHash = await hashPassword(driver.password);
    await prisma.user.upsert({
      where: { email: driver.email },
      update: { passwordHash, role: "DRIVER", isActive: true },
      create: {
        email: driver.email,
        passwordHash,
        role: "DRIVER",
        isActive: true,
        citizenProfile: {
          create: { fullName: driver.fullName },
        },
      },
    });
    console.log(`  ✅ ${driver.email} → ${driver.fullName} (${routeName})`);
  }
  console.log("");

  // --------------------------------------------------------------------
  // Step 3: Create 5 vehicles
  // --------------------------------------------------------------------
  console.log("Step 3: Creating 5 vehicles…");
  for (const [routeName, cfg] of Object.entries(ROUTE_DRIVERS)) {
    const area = areas.find((a) => a.name === routeName);
    const driver = await prisma.user.findUnique({ where: { email: cfg.email } });
    if (!area || !driver) {
      console.warn(`  ⚠️ Missing area or driver for ${routeName}`);
      continue;
    }

    await prisma.vehicle.upsert({
      where: { plateNumber: cfg.plate },
      update: {
        name: cfg.vehicleName,
        driverId: driver.id,
        areaId: area.id,
        isActive: true,
      },
      create: {
        plateNumber: cfg.plate,
        name: cfg.vehicleName,
        driverId: driver.id,
        areaId: area.id,
        isActive: true,
      },
    });
    console.log(`  ✅ ${cfg.plate} → ${routeName} (driver: ${cfg.email})`);
  }
  console.log("");

  // --------------------------------------------------------------------
  // Step 4: Populate CollectionSchedule (what the citizen app reads)
  // --------------------------------------------------------------------
  console.log("Step 4: Populating CollectionSchedule for citizens…");
  for (const [routeName, days] of Object.entries(ROUTE_DAYS)) {
    const area = areas.find((a) => a.name === routeName);
    if (!area) continue;

    const cfg = ROUTE_DRIVERS[routeName];

    // Delete old schedules for this area (idempotent)
    await prisma.collectionSchedule.deleteMany({ where: { areaId: area.id } });

    for (const dayOfWeek of days) {
      await prisma.collectionSchedule.create({
        data: {
          areaId: area.id,
          dayOfWeek,
          startTime: "05:00",
          vehicle: `${cfg.plate} ${cfg.vehicleName}`,
          driver: cfg.fullName,
          workers: "Mr. Worker 1, Mr. Worker 2",
        },
      });
    }
    console.log(`  ✅ ${routeName}: ${days.length} day(s) scheduled`);
  }
  console.log("");

  // --------------------------------------------------------------------
  // Summary
  // --------------------------------------------------------------------
  const [areasCount, driversCount, vehiclesCount, schedulesCount, placesWithCoords] =
    await Promise.all([
      prisma.area.count(),
      prisma.user.count({ where: { role: "DRIVER" } }),
      prisma.vehicle.count(),
      prisma.collectionSchedule.count(),
      prisma.place.count({ where: { latitude: { not: null }, longitude: { not: null } } }),
    ]);

  console.log("=== Final state ===");
  console.log(`  Areas:                 ${areasCount}`);
  console.log(`  Drivers:               ${driversCount}`);
  console.log(`  Vehicles:              ${vehiclesCount}`);
  console.log(`  CollectionSchedules:   ${schedulesCount}`);
  console.log(`  Places with coords:    ${placesWithCoords}`);
  console.log("\n✅ Stage 1A complete.");
  console.log("\nTest accounts:");
  for (const [route, cfg] of Object.entries(ROUTE_DRIVERS)) {
    console.log(`  ${route}: ${cfg.email} / ${cfg.password}`);
  }
}

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });