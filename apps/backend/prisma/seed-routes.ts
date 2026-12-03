import 'dotenv/config';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaPg } from '@prisma/adapter-pg';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL missing');

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

type RouteConfig = {
  name: string;
  days: { dayOfWeek: number; placeNames: string[] }[];
};

// Route C stops (from your original seed)
const ROUTE_C_STOPS: Record<number, string[]> = {
  1: ['Isuru Mawatha', '1st Cross Road', '2nd Cross Road', '4th Cross Road', 'V. Seetha Road', 'Hapugala', 'Rathnagiriwatta'],
  2: ['Watareka Kalupahana', 'Samanala Uyana', 'Kohombange Watta', 'Tiny Road', 'Mihindu Mawatha', 'Kodithuwakku Watta', 'Isuru Area'],
  3: ['Hirimbura', 'Godakanda', 'Justin Kanda', 'Gamunu Mawatha', 'Grace City', 'Prarthana Area'],
  4: ['Nawinna', 'Nariduwa', 'Supreme City', 'Kahaduwatta', 'Puwakwatta', 'D.I.C. City'],
  5: ['Kithulampitiya', 'Sethsiri Mawatha', 'Edirisinhna Mawatha', 'Hapugala', 'Atambagaha Junction', 'Ukuwatta', 'Bimbirigoda', 'Digoda'],
};

// Route A stops
const ROUTE_A_STOPS: Record<number, string[]> = {
  1: ['Kalegana Junction', 'Lendæwa Road', 'Southern Provincial Council', 'Polkandawila Road', 'Finance Land Three', 'Egodakanatta', 'Watareka Temple Road', 'Piyadigama Dadalla'],
  2: ['Kalegana Junction', 'Gintota Railway Road', 'Flywood Road', 'Hillur Church Road', 'Thuparama Bharadwaja Manta'],
  3: ['Ginikurunda Kanda', 'Welipitimodara', 'Maha Hapugala', 'Godawatta', 'Kuruduwatta'],
  4: ['Kalegana Junction', 'Lendæwa Road', 'Ginikurunda Kanda', 'Welipitimodara', 'Abdul Azeez Mawatha', 'Kuruduwatta', 'Samanala Uyana', 'Gintota Railway Road'],
  5: ['Kalegana Junction', 'Piyadigama', 'Bope', 'Kingscourt Land', 'Tsunami Village', 'Elabada'],
};

// Route B stops
const ROUTE_B_STOPS: Record<number, string[]> = {
  1: ['Sarasavi Uyana', 'Sarasavi Asapuwa'],
  2: ['Ape Gama Ratnayake Watta', 'Beraliyadola Watta', 'Aluth Watta', 'Parana Watta', 'Army Village'],
  3: ['Godalinda Watta', 'Universal City', 'Batuwanthudawa Road', 'Access Finance', 'Panorama Garden', 'Niladeniya Narangahawatta'],
  4: ['Sea Line Finance', 'Niladeniya Finance', 'Mount Pleasant Watta', 'Jana Udana Village', 'Darlington Watta'],
  5: ['Centreatas Watta', 'Pengiri Watta', 'Hapugala Temple Road', 'Wakwella Training Institute'],
};

// Route D stops
const ROUTE_D_STOPS: Record<number, string[]> = {
  1: ['Kalegana to Thotagoda', 'Cargills', 'Ruhunu Hospital', 'Commercial Complex', 'Dakshinapaya', 'Government Housing'],
  2: ['Kalegana to Poddala', 'Ovenmo Restaurant'],
  3: ['Kalegana to Molligoda'],
  4: ['Kalegana to Karapitiya Maternity Hospital', 'Meepawala'],
  5: ['Kalegana to Poddala Main Road'],
};

// Route E stops
const ROUTE_E_STOPS: Record<number, string[]> = {
  1: ['Crystal City', 'Sunshine Garden', 'Bogahawella', 'Pandora Montessori Road', 'Labuduwa'],
  2: ['Meepawala Temple Road', 'Meepawala Sub Office', 'Holuwagoda Devalaya Road', 'Araliya Uyana', 'Ranaviru Prasanna Mawatha', 'Uluwitike Temple Road', 'Opatha Road', 'Pelpolawatta Godakanda Road'],
  3: ['River Park', 'Buddika House Road', 'Bangalawatta Cross Road', 'Godakanda Road', 'Pelpolawatta', 'Sarappu Watta', 'Kirimetimulla'],
  4: ['River Park', 'Holuwagoda Devalaya Road', 'Finance Land', 'Labuduwa', 'Thuththiripitiya', 'Government Housing Road'],
  5: ['River Park', 'Crystal City', 'Brightway Class', 'Aegis Elaperuma Mawatha', 'Sangharathana Mawatha', 'Health Medical Officer Office Road', 'Godakanda Temple Road', 'Takkiyawatta Road', 'Hikgahawatta', 'Sewa Piyasa Road'],
  6: ['River Park', 'Labuduwa Commercial Complex', 'Morris Road', 'Primrose Park', 'Kapuhempala Road', 'Bedipara'],
};

const ROUTES: Record<string, Record<number, string[]>> = {
  'Route A': ROUTE_A_STOPS,
  'Route B': ROUTE_B_STOPS,
  'Route C': ROUTE_C_STOPS,
  'Route D': ROUTE_D_STOPS,
  'Route E': ROUTE_E_STOPS,
};

async function main() {
  console.log('Seeding route schedules and stops...\n');

  for (const [routeName, daysMap] of Object.entries(ROUTES)) {
    const area = await prisma.area.findUnique({ where: { name: routeName } });
    if (!area) {
      console.warn(`⚠️  Area not found: ${routeName} — skipping`);
      continue;
    }

    // Wipe existing schedules for this area (idempotent)
    await prisma.routeSchedule.deleteMany({ where: { areaId: area.id } });

    let totalStops = 0;
    for (const [dayStr, placeNames] of Object.entries(daysMap)) {
      const dayOfWeek = Number(dayStr);

      const schedule = await prisma.routeSchedule.create({
        data: {
          areaId: area.id,
          dayOfWeek,
          startTime: '06:00',
        },
      });

      let order = 1;
      let added = 0;
      let skipped = 0;

      for (const placeName of placeNames) {
        const place = await prisma.place.findUnique({ where: { name: placeName } });
        if (!place) {
          console.warn(`    ⚠️  place not found: "${placeName}" — skipping`);
          skipped++;
          continue;
        }

        await prisma.routeStop.create({
          data: {
            scheduleId: schedule.id,
            placeId: place.id,
            order,
          },
        });

        order++;
        added++;
      }

      totalStops += added;
      console.log(`  ${routeName} day ${dayOfWeek}: ${added} stops${skipped > 0 ? ` (${skipped} skipped)` : ''}`);
    }

    console.log(`✅ ${routeName}: ${daysMap ? Object.keys(daysMap).length : 0} day(s), ${totalStops} stops\n`);
  }

  const totals = await Promise.all([
    prisma.routeSchedule.count(),
    prisma.routeStop.count(),
  ]);

  console.log(`\n=== Final ===`);
  console.log(`  RouteSchedules: ${totals[0]}`);
  console.log(`  RouteStops:     ${totals[1]}`);
  console.log('✅ Done.');
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });