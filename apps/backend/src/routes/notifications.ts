import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';

export const notificationsRouter = Router();

/**
 * GET /api/v1/notifications
 * List the signed-in user's notifications, newest first.
 * Query params:
 *   - unreadOnly: if "1", only returns unread notifications
 *   - limit: max records (default 50, max 100)
 */
notificationsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const query = z
      .object({
        unreadOnly: z.enum(['0', '1']).optional(),
        limit: z.coerce.number().int().min(1).max(100).optional(),
      })
      .parse(req.query);

    const unreadOnly = query.unreadOnly === '1';
    const limit = query.limit ?? 50;

    const notifications = await prisma.notification.findMany({
      where: {
        userId: req.user!.id,
        ...(unreadOnly ? { readAt: null } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    const unreadCount = await prisma.notification.count({
      where: { userId: req.user!.id, readAt: null },
    });

    res.json({
      success: true,
      data: {
        notifications,
        unreadCount,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/notifications/:id/read
 * Mark one notification as read.
 */
notificationsRouter.post('/:id/read', requireAuth, async (req, res, next) => {
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);

    const result = await prisma.notification.updateMany({
      where: { id, userId: req.user!.id, readAt: null },
      data: { readAt: new Date() },
    });

    if (result.count === 0) {
      // Either it doesn't exist, or it was already read
      const exists = await prisma.notification.findFirst({
        where: { id, userId: req.user!.id },
        select: { id: true },
      });
      if (!exists) {
        return res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Notification not found' },
        });
      }
    }

    res.json({ success: true, data: { ok: true } });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/notifications/read-all
 * Mark every unread notification as read for the signed-in user.
 */
notificationsRouter.post('/read-all', requireAuth, async (req, res, next) => {
  try {
    const result = await prisma.notification.updateMany({
      where: { userId: req.user!.id, readAt: null },
      data: { readAt: new Date() },
    });
    res.json({ success: true, data: { count: result.count } });
  } catch (err) {
    next(err);
  }
});