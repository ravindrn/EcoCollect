import mqtt from 'mqtt';
import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';

const MQTT_URL = process.env.MQTT_BROKER_URL ?? 'mqtt://broker.emqx.io:1883';
const TOPIC_PREFIX = 'ecocollect/ruhuna/smartbin';

export function startIotListener() {
  const client = mqtt.connect(MQTT_URL, {
    clientId: `ecocollect-backend-${Math.random().toString(16).slice(2, 10)}`,
    reconnectPeriod: 3000,
    connectTimeout: 5000,
  });

  client.on('connect', () => {
    logger.info(`[IoT] Connected to MQTT broker at ${MQTT_URL}`);

    client.subscribe(`${TOPIC_PREFIX}/+/telemetry`, (err, granted) => {
      if (err) {
        logger.error({ err }, '[IoT] Failed to subscribe');
        return;
      }
      logger.info(
        { granted },
        `[IoT] Subscribed to ${TOPIC_PREFIX}/+/telemetry`,
      );
    });
  });

  client.on('message', async (topic, message) => {
    try {
      const payload = JSON.parse(message.toString());

      logger.info(
        {
          topic,
          binId: payload.binId,
          fillLevel: payload.fillLevel,
          weightKg: payload.weightKg,
          status: payload.status,
        },
        '[IoT] SmartBin telemetry received',
      );

      if (!payload.binId) {
        logger.warn({ topic }, '[IoT] Payload missing binId — skipping DB write');
        return;
      }

      // Upsert bin: update fill/weight/status, create if it doesn't exist
      await prisma.smartBin.upsert({
        where: { binId: payload.binId },
        update: {
          fillLevel: payload.fillLevel ?? 0,
          weightKg: payload.weightKg ?? 0,
          maxWeightKg: payload.maxWeightKg ?? 30,
          status: payload.status ?? 'OK',
          lastSeenAt: new Date(),
        },
        create: {
          binId: payload.binId,
          name: `Bin ${payload.binId}`,
          fillLevel: payload.fillLevel ?? 0,
          weightKg: payload.weightKg ?? 0,
          maxWeightKg: payload.maxWeightKg ?? 30,
          status: payload.status ?? 'OK',
          lastSeenAt: new Date(),
        },
      });
    } catch (err) {
      logger.error({ err, topic }, '[IoT] Failed to process MQTT message');
    }
  });

  client.on('error', (err) => {
    logger.error({ err }, '[IoT] MQTT connection error');
  });

  client.on('reconnect', () => {
    logger.warn('[IoT] Reconnecting to MQTT broker…');
  });

  client.on('offline', () => {
    logger.warn('[IoT] MQTT client offline');
  });

  return client;
}