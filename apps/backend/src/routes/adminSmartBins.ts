import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const adminSmartBinsRouter = Router();

adminSmartBinsRouter.get(
  '/smart-bins',
  requireAuth,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      const bins = await prisma.smartBin.findMany({
        orderBy: { binId: 'asc' },
        include: {
          area: { select: { id: true, name: true } },
        },
      });

      const now = Date.now();
      const OFFLINE_THRESHOLD_MS = 5 * 60 * 1000;

      res.set('Cache-Control', 'no-store');
      res.json({
        success: true,
        data: bins.map((b) => {
          const isOffline = now - b.lastSeenAt.getTime() > OFFLINE_THRESHOLD_MS;
          return {
            id: b.id,
            binId: b.binId,
            name: b.name,
            areaName: b.area?.name ?? null,
            latitude: b.latitude,
            longitude: b.longitude,
            fillLevel: b.fillLevel,
            weightKg: b.weightKg,
            maxWeightKg: b.maxWeightKg,
            status: b.status,
            isOffline,
            lastSeenAt: b.lastSeenAt,
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  },
);