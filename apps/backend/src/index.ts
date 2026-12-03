
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./lib/logger.js";
import { startDailyExpiryJob } from "./services/dailyExpiry.js";

const app = createApp();

app.listen(env.PORT, () => {
  logger.info(`EcoCollect backend listening on http://localhost:${env.PORT}`);
  logger.info(`Health check: http://localhost:${env.PORT}/api/v1/health`);
  logger.info(`LAN accessible at http://10.42.0.179:${env.PORT} (use this from Expo Go)`);

  // Start automatic midnight expiry (Sri Lanka time).
  startDailyExpiryJob();
});
