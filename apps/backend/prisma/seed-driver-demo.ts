/**
 * Seed a demo vehicle, area, and route for driver@ecocollect.local
 * so the driver app's home screen shows real data.
 *
 * Usage: npx tsx prisma/seed-driver-demo.ts
 */
import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is not set");

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

// Bope-Poddala, Galle district — approximate coordinates
const PLACES = [
  { name: "Bope Junction",       latitude: 6.0727, longitude: 80.2166 },
  { name: "Poddala Temple",      latitude: 6.0783, longitude: 80.2184 },
  { name: "Wakwella Road",       latitude: 6.0812, longitude: 80.2201 },
  { name: "Katugoda Market",     latitude: 6.0689, longitude: 80.2142 },
  { name: "Unawatuna Junction",  latitude: 6.0103, longitude: 80.2489 },
];

async function main() {
  const driver = await prisma.user.findUnique({
    where: { email: "driver@ecocollect.local" },
  });
  if (!driver) throw new Error("driver@ecocollect.local not found. Run pnpm prisma db seed first.");

  // Give the driver a profile so the subtitle shows a real name
  await prisma.citizenProfile.upsert({
    where: { userId: driver.id },
    update: { fullName: "Sujith Perera" },
    create: {
      userId: driver.id,
      fullName: "Sujith Perera",
      phone: "+94 77 123 4567",
      wardDivision: "Bope-Poddala",
    },
  });

  const area = await prisma.area.upsert({
    where: { name: "Bope-Poddala" },
    update: { isActive: true },
    create: { name: "Bope-Poddala", isActive: true, color: "#2E7D32" },
  });

  const places = [];
  for (const p of PLACES) {
    const place = await prisma.place.upsert({
      where: { name: p.name },
      update: { latitude: p.latitude, longitude: p.longitude, areaId: area.id },
      create: {
        name: p.name,
        areaId: area.id,
        latitude: p.latitude,
        longitude: p.longitude,
      },
    });
    places.push(place);
  }

  const vehicle = await prisma.vehicle.upsert({
    where: { plateNumber: "RI 4521" },
    update: { driverId: driver.id, areaId: area.id, isActive: true },
    create: {
      plateNumber: "RI 4521",
      name: "Tractor",
      driverId: driver.id,
      areaId: area.id,
      isActive: true,
    },
  });

  // Route schedules for Mon–Sat
  const createdDays: number[] = [];
  for (let day = 1; day <= 6; day++) {
    const schedule = await prisma.routeSchedule.upsert({
      where: { areaId_dayOfWeek: { areaId: area.id, dayOfWeek: day } },
      update: { startTime: "06:00" },
      create: { areaId: area.id, dayOfWeek: day, startTime: "06:00" },
    });

    await prisma.routeStop.deleteMany({ where: { scheduleId: schedule.id } });

    for (let i = 0; i < places.length; i++) {
      await prisma.routeStop.create({
        data: { scheduleId: schedule.id, placeId: places[i].id, order: i + 1 },
      });
    }
    createdDays.push(day);
  }

  console.log("✅ Driver demo seed complete:");
  console.log(`   User:    ${driver.email} (${driver.role})`);
  console.log(`   Profile: Sujith Perera`);
  console.log(`   Area:    ${area.name} (id=${area.id})`);
  console.log(`   Vehicle: ${vehicle.plateNumber} assigned to driver`);
  console.log(`   Places:  ${places.length} stops`);
  console.log(`   Routes:  days ${createdDays.join(", ")} (Mon–Sat)`);

  const today = new Date().getDay();
  console.log(`\nToday is day ${today} (Sun=0).`);
  if (today === 0) {
    console.log("   ⚠️  Sunday — no route seeded for Sundays. Add day 0 or test on a weekday.");
  } else {
    console.log("   ✅ Today has a route — home screen will show it.");
  }
}

main()
  .catch((e) => {
    console.error("Seed failed:", e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });