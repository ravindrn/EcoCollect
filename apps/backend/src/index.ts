import 'dotenv/config';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { startIotListener } from './services/iotListener.js';

const app = createApp();

app.listen(env.PORT, '0.0.0.0', () => {
  logger.info(`EcoCollect backend listening on http://localhost:${env.PORT}`);
  logger.info(`Health check: http://localhost:${env.PORT}/api/v1/health`);
  logger.info(`Bound to 0.0.0.0 (accessible from LAN/Wokwi)`);

  // Start MQTT listener for SmartBin telemetry
  try {
    startIotListener();
  } catch (err) {
    logger.error({ err }, '[IoT] Failed to start listener');
  }
});