import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { usersRouter } from './routes/users.js';
import { adminRouter } from './routes/admin.js';
import { adminComplaintsRouter } from './routes/adminComplaints.js';
import { adminVehiclesRouter } from './routes/adminVehicles.js';
import { adminRoutesRouter } from './routes/adminRoutes.js';
import { vehiclesRouter } from './routes/vehicles.js';
import { complaintsRouter } from './routes/complaints.js';
import { announcementsRouter } from './routes/announcements.js';
import { announcementsAdminRouter } from './routes/announcementsAdmin.js';
import { areasRouter } from './routes/areas.js';
import { areasAdminRouter } from './routes/areasAdmin.js';
import { placesRouter } from './routes/places.js';
import { schedulesRouter } from './routes/schedules.js';
import { communityUpdatesRouter } from './routes/communityUpdates.js';
import { uploadsDir } from './lib/uploads.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { adminSmartBinsRouter } from './routes/adminSmartBins.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: env.corsOrigins.length ? env.corsOrigins : true,
      credentials: false,
    }),
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(pinoHttp({ logger }));

  app.use('/uploads', express.static(uploadsDir));

  app.use('/api/v1/health', healthRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/users', usersRouter);

  app.use('/api/v1/admin', adminRouter);
  app.use('/api/v1/admin', adminComplaintsRouter);
  app.use('/api/v1/admin', adminVehiclesRouter);
  app.use('/api/v1/admin', adminRoutesRouter);
  app.use('/api/v1/admin/announcements', announcementsAdminRouter);
  app.use('/api/v1/admin/areas', areasAdminRouter);

  app.use('/api/v1/vehicles', vehiclesRouter);
  app.use('/api/v1/complaints', complaintsRouter);
  app.use('/api/v1/announcements', announcementsRouter);
  app.use('/api/v1/areas', areasRouter);
  app.use('/api/v1/places', placesRouter);
  app.use('/api/v1/schedules', schedulesRouter);
  app.use('/api/v1/community-updates', communityUpdatesRouter);
  app.use('/api/v1/admin', adminSmartBinsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}