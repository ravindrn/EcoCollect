
import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "../src/lib/password.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL missing");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

const ROUTES = [
  {
    route: "Route A",
    plate: "WP-KA-1234",
    email: "driver.a@ecocollect.local",
    password: "DriverA123!",
    fullName: "Mr. Sujith",
  },
  {
    route: "Route B",
    plate: "WP-KA-5678",
    email: "driver.b@ecocollect.local",
    password: "DriverB123!",
    fullName: "Mr. U.G. Lahiru Prabhath",
  },
  {
    route: "Route C",
    plate: "WP-KA-1235",
    email: "driver.c@ecocollect.local",
    password: "DriverC123!",
    fullName: "Mr. K.K. Tharaka",
  },
  {
    route: "Route D",
    plate: "WP-KA-1236",
    email: "driver.d@ecocollect.local",
    password: "DriverD123!",
    fullName: "Mr. K.H.C. Hemanna",
  },
  {
    route: "Route E",
    plate: "WP-KA-1237",
    email: "driver.e@ecocollect.local",
    password: "DriverE123!",
    fullName: "Mr. H.G. Vipula Suranga",
  },
];

async function main() {
  console.log("Preparing driver passwords...");

  const prepared = await Promise.all(
    ROUTES.map(async (item) => ({
      ...item,
      passwordHash: await hashPassword(item.password),
    })),
  );

  await prisma.$transaction(async (tx) => {
    for (const item of prepared) {
      const area = await tx.area.findUnique({
        where: { name: item.route },
      });

      const vehicle = await tx.vehicle.findUnique({
        where: { plateNumber: item.plate },
      });

      if (!area) {
        throw new Error(`Area not found: ${item.route}`);
      }

      if (!vehicle) {
        throw new Error(`Vehicle not found: ${item.plate}`);
      }

      if (
        vehicle.areaId &&
        vehicle.areaId !== area.id
      ) {
        throw new Error(
          `${item.plate} is already assigned to another area`,
        );
      }

      const existingUser = await tx.user.findUnique({
        where: { email: item.email },
      });

      if (existingUser && existingUser.role !== "DRIVER") {
        throw new Error(
          `${item.email} already belongs to a non-driver account`,
        );
      }

      if (
        vehicle.driverId &&
        vehicle.driverId !== existingUser?.id
      ) {
        throw new Error(
          `${item.plate} is already assigned to another driver`,
        );
      }

      const user = await tx.user.upsert({
        where: { email: item.email },
        update: {
          passwordHash: item.passwordHash,
          role: "DRIVER",
          isActive: true,
        },
        create: {
          email: item.email,
          passwordHash: item.passwordHash,
          role: "DRIVER",
          isActive: true,
        },
      });

      const otherVehicle = await tx.vehicle.findFirst({
        where: {
          driverId: user.id,
          id: { not: vehicle.id },
        },
      });

      if (otherVehicle) {
        throw new Error(
          `${item.email} is already assigned to ${otherVehicle.plateNumber}`,
        );
      }

      await tx.citizenProfile.upsert({
        where: { userId: user.id },
        update: { fullName: item.fullName },
        create: {
          userId: user.id,
          fullName: item.fullName,
        },
      });

      await tx.vehicle.update({
        where: { id: vehicle.id },
        data: {
          driverId: user.id,
          areaId: area.id,
        },
      });

      console.log(
        `Prepared ${item.route}: ${item.email} -> ${item.plate}`,
      );
    }
  });

  console.log("\nDriver accounts and vehicle assignments completed.");

  console.log("\nDevelopment test accounts:");
  for (const item of ROUTES) {
    console.log(
      `${item.route}: ${item.email} / ${item.password}`,
    );
  }
}

main()
  .catch((error) => {
    console.error("\nRepair failed. Transaction was rolled back.");
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
