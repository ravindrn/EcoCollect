import 'dotenv/config';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaPg } from '@prisma/adapter-pg';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL missing');

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

// Approximate centroids per route area (Bope-Poddala / Galle, Sri Lanka)
const AREA_CENTROIDS: Record<string, { lat: number; lng: number }> = {
  'Route A': { lat: 6.0436, lng: 80.2188 },
  'Route B': { lat: 6.0351, lng: 80.2148 },
  'Route C': { lat: 6.0534, lng: 80.2251 },
  'Route D': { lat: 6.0277, lng: 80.2162 },
  'Route E': { lat: 6.0632, lng: 80.2031 },
};

// Place names per route area (matches seed-routes.ts exactly)
const PLACES_BY_AREA: Record<string, string[]> = {
  'Route A': [
    'Kalegana Junction', 'Lendæwa Road', 'Southern Provincial Council',
    'Polkandawila Road', 'Finance Land Three', 'Egodakanatta',
    'Watareka Temple Road', 'Piyadigama Dadalla', 'Gintota Railway Road',
    'Flywood Road', 'Hillur Church Road', 'Thuparama Bharadwaja Manta',
    'Ginikurunda Kanda', 'Welipitimodara', 'Maha Hapugala', 'Godawatta',
    'Kuruduwatta', 'Abdul Azeez Mawatha', 'Samanala Uyana', 'Piyadigama',
    'Bope', 'Kingscourt Land', 'Tsunami Village', 'Elabada',
  ],
  'Route B': [
    'Sarasavi Uyana', 'Sarasavi Asapuwa', 'Ape Gama Ratnayake Watta',
    'Beraliyadola Watta', 'Aluth Watta', 'Parana Watta', 'Army Village',
    'Godalinda Watta', 'Universal City', 'Batuwanthudawa Road',
    'Access Finance', 'Panorama Garden', 'Niladeniya Narangahawatta',
    'Sea Line Finance', 'Niladeniya Finance', 'Mount Pleasant Watta',
    'Jana Udana Village', 'Darlington Watta', 'Centreatas Watta',
    'Pengiri Watta', 'Hapugala Temple Road', 'Wakwella Training Institute',
  ],
  'Route C': [
    'Isuru Mawatha', '1st Cross Road', '2nd Cross Road', '4th Cross Road',
    'V. Seetha Road', 'Hapugala', 'Rathnagiriwatta', 'Watareka Kalupahana',
    'Kohombange Watta', 'Tiny Road', 'Mihindu Mawatha', 'Kodithuwakku Watta',
    'Isuru Area', 'Hirimbura', 'Godakanda', 'Justin Kanda', 'Gamunu Mawatha',
    'Grace City', 'Prarthana Area', 'Nawinna', 'Nariduwa', 'Supreme City',
    'Kahaduwatta', 'Puwakwatta', 'D.I.C. City', 'Kithulampitiya',
    'Sethsiri Mawatha', 'Edirisinhna Mawatha', 'Atambagaha Junction',
    'Ukuwatta', 'Bimbirigoda', 'Digoda',
  ],
  'Route D': [
    'Kalegana to Thotagoda', 'Cargills', 'Ruhunu Hospital',
    'Commercial Complex', 'Dakshinapaya', 'Government Housing',
    'Kalegana to Poddala', 'Ovenmo Restaurant', 'Kalegana to Molligoda',
    'Kalegana to Karapitiya Maternity Hospital', 'Meepawala',
    'Kalegana to Poddala Main Road',
  ],
  'Route E': [
    'Crystal City', 'Sunshine Garden', 'Bogahawella',
    'Pandora Montessori Road', 'Labuduwa', 'Meepawala Temple Road',
    'Meepawala Sub Office', 'Holuwagoda Devalaya Road', 'Araliya Uyana',
    'Ranaviru Prasanna Mawatha', 'Uluwitike Temple Road', 'Opatha Road',
    'Pelpolawatta Godakanda Road', 'River Park', 'Buddika House Road',
    'Bangalawatta Cross Road', 'Godakanda Road', 'Pelpolawatta',
    'Sarappu Watta', 'Kirimetimulla', 'Finance Land', 'Thuththiripitiya',
    'Government Housing Road', 'Brightway Class', 'Aegis Elaperuma Mawatha',
    'Sangharathana Mawatha', 'Health Medical Officer Office Road',
    'Godakanda Temple Road', 'Takkiyawatta Road', 'Hikgahawatta',
    'Sewa Piyasa Road', 'Labuduwa Commercial Complex', 'Morris Road',
    'Primrose Park', 'Kapuhempala Road', 'Bedipara',
  ],
};

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

async function main() {
  console.log('Seeding all places...\n');

  let total = 0;
  for (const [areaName, placeNames] of Object.entries(PLACES_BY_AREA)) {
    const area = await prisma.area.findUnique({ where: { name: areaName } });
    if (!area) {
      console.warn(`⚠️  Area not found: ${areaName} — skipping`);
      continue;
    }

    const centroid = AREA_CENTROIDS[areaName] ?? { lat: 6.04, lng: 80.22 };
    let created = 0;

    for (const name of placeNames) {
      // Deterministic small offset per place so pins spread on the map
      const seed = hashString(name);
      const latOffset = ((seed % 100) - 50) / 1000;
      const lngOffset = (((seed >> 8) % 100) - 50) / 1000;

      await prisma.place.upsert({
        where: { name },
        update: {
          areaId: area.id,
          latitude: centroid.lat + latOffset,
          longitude: centroid.lng + lngOffset,
        },
        create: {
          name,
          areaId: area.id,
          latitude: centroid.lat + latOffset,
          longitude: centroid.lng + lngOffset,
        },
      });
      created++;
    }

    total += created;
    console.log(`✅ ${areaName}: ${created} places`);
  }

  const count = await prisma.place.count();
  console.log(`\n=== Final ===`);
  console.log(`  Places in DB: ${count}`);
  console.log('✅ Done.');
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });