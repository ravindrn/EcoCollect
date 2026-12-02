import cron from "node-cron";
import { prisma } from "../lib/prisma.js";
import { getSriLankaMidnight } from "../utils/sriLankaTime.js";

export async function deleteExpiredDailyUpdates() {
  const todayMidnight = getSriLankaMidnight();

  const [communityResult, announcementResult] =
    await prisma.$transaction([
      // Delete Community Updates posted before today's midnight.
      prisma.communityUpdate.deleteMany({
        where: {
          createdAt: {
            lt: todayMidnight,
          },
        },
      }),

      // Delete previously published Council Updates.
      prisma.announcement.deleteMany({
        where: {
          status: "PUBLISHED",
          publishedAt: {
            lt: todayMidnight,
          },
        },
      }),
    ]);

  console.log(
    `[Daily Expiry] Deleted ${communityResult.count} Community Updates`,
  );

  console.log(
    `[Daily Expiry] Deleted ${announcementResult.count} Council Updates`,
  );
}

export function startDailyExpiryJob() {
  // Clean expired updates when the backend starts.
  void deleteExpiredDailyUpdates().catch((error) => {
    console.error("[Daily Expiry] Startup cleanup failed:", error);
  });

  // Run automatically every day at 12.00 AM Sri Lanka time.
  cron.schedule(
    "0 0 * * *",
    async () => {
      try {
        console.log("[Daily Expiry] Starting midnight cleanup...");

        await deleteExpiredDailyUpdates();

        console.log("[Daily Expiry] Cleanup completed.");
      } catch (error) {
        console.error("[Daily Expiry] Scheduled cleanup failed:", error);
      }
    },
    {
      timezone: "Asia/Colombo",
    },
  );

  console.log("[Daily Expiry] Midnight cleanup job scheduled.");
}