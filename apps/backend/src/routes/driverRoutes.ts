import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { z } from 'zod';

export const driverRoutesRouter = Router();


/**
 * POST /api/v1/routes/me/trip/start
 * Starts a collection trip for the driver's assigned vehicle.
 */
driverRoutesRouter.post(
  '/me/trip/start',
  requireAuth,
  requireRole('DRIVER'),
  async (req, res, next) => {
    try {
      const vehicles = await prisma.vehicle.findMany({
        where: {
          driverId: req.user!.id,
          isActive: true,
          areaId: { not: null },
        },
        take: 2,
        select: {
          id: true,
          plateNumber: true,
          name: true,
          areaId: true,
        },
      });

      if (vehicles.length === 0) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'NO_ASSIGNED_VEHICLE',
            message: 'No active vehicle is assigned to your account',
          },
        });
      }

      if (vehicles.length > 1) {
        return res.status(409).json({
          success: false,
          error: {
            code: 'MULTIPLE_ASSIGNED_VEHICLES',
            message: 'Multiple active vehicles are assigned to your account',
          },
        });
      }

      const vehicle = vehicles[0]!;

      const activeTrips = await prisma.vehicleTrip.findMany({
        where: {
          driverId: req.user!.id,
          endedAt: null,
        },
        take: 1,
      });

      if (activeTrips.length > 0) {
        return res.status(409).json({
          success: false,
          error: {
            code: 'TRIP_ALREADY_ACTIVE',
            message: 'You already have an active trip',
          },
        });
      }

      const trip = await prisma.vehicleTrip.create({
        data: {
          vehicleId: vehicle.id,
          driverId: req.user!.id,
          areaId: vehicle.areaId!,
        },
      });

      return res.status(201).json({
        success: true,
        data: {
          trip,
          vehicle,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);
/**
 * POST /api/v1/routes/me/trip/end
 * Ends the currently active trip for the driver's assigned vehicle.
 */
driverRoutesRouter.post(
  '/me/trip/end',
  requireAuth,
  requireRole('DRIVER'),
  async (req, res, next) => {
    try {
      const activeTrips = await prisma.vehicleTrip.findMany({
        where: {
          driverId: req.user!.id,
          endedAt: null,
        },
        take: 2,
      });

      if (activeTrips.length === 0) {
        return res.status(404).json({
          success: false,
          error: {
            code: 'NO_ACTIVE_TRIP',
            message: 'There is no active trip to end',
          },
        });
      }

      if (activeTrips.length > 1) {
        return res.status(409).json({
          success: false,
          error: {
            code: 'MULTIPLE_ACTIVE_TRIPS',
            message: 'Multiple active trips exist for your account',
          },
        });
      }

      const activeTrip = activeTrips[0]!;

      const trip = await prisma.vehicleTrip.update({
        where: { id: activeTrip.id },
        data: { endedAt: new Date() },
      });

      return res.json({
        success: true,
        data: { trip },
      });
    } catch (err) {
      next(err);
    }
  },
);

driverRoutesRouter.get('/me', requireAuth, requireRole('DRIVER', 'ADMIN'), async (req, res, next) => {
  try {
    const vehicles = await prisma.vehicle.findMany({
      where: {
        driverId: req.user!.id,
        isActive: true,
        areaId: { not: null },
      },
      take: 2,
    });

    if (vehicles.length === 0) {
      return res.json({ success: true, data: null });
    }

    if (vehicles.length > 1) {
      return res.status(409).json({
        success: false,
        error: {
          code: 'MULTIPLE_ASSIGNED_VEHICLES',
          message: 'Multiple active vehicles are assigned to your account',
        },
      });
    }

    const vehicle = vehicles[0]!;

    const schedule = await prisma.routeSchedule.findUnique({
      where: {
        areaId_dayOfWeek: {
          areaId: vehicle.areaId!,
          dayOfWeek: new Date().getDay(),
        },
      },
      include: {
        area: true,
        stops: {
          orderBy: { order: 'asc' },
          include: { place: true },
        },
      },
    });

    if (!schedule) {
      return res.json({ success: true, data: null });
    }

    return res.json({
      success: true,
      data: {
        routeId: schedule.area.id,
        routeName: schedule.area.name,
        startTime: schedule.startTime,
        vehicle: {
          id: vehicle.id,
          plateNumber: vehicle.plateNumber,
          name: vehicle.name,
        },
        stops: schedule.stops.map((stop) => ({
          id: stop.id,
          order: stop.order,
          placeId: stop.place.id,
          name: stop.place.name,
          latitude: stop.place.latitude,
          longitude: stop.place.longitude,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/routes/me/visits
 * Today's visits for the signed-in driver.
 * Returns the stop IDs that have already been marked arrived.
 */
driverRoutesRouter.get('/me/visits', requireAuth, requireRole('DRIVER', 'ADMIN'), async (req, res, next) => {
  try {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const visits = await prisma.routeStopVisit.findMany({
      where: {
        driverId: req.user!.id,
        visitDate: today,
      },
      select: { stopId: true, visitedAt: true },
    });

    res.json({
      success: true,
      data: {
        visitedStopIds: visits.map((v) => v.stopId),
        visits,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/routes/me/stops/:stopId/arrive
 * Records that the driver has arrived at a stop today.
 * Idempotent — calling twice on the same day does not create a duplicate.
 */
driverRoutesRouter.post(
  '/me/stops/:stopId/arrive',
  requireAuth,
  requireRole('DRIVER', 'ADMIN'),
  async (req, res, next) => {
    try {
      const { stopId } = z.object({ stopId: z.string().uuid() }).parse(req.params);

      const stop = await prisma.routeStop.findUnique({
        where: { id: stopId },
        select: { id: true, schedule: { select: { areaId: true } } },
      });
      if (!stop) {
        return res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Stop not found' },
        });
      }

      // Authorization: driver must have a vehicle in this stop's area
      if (req.user!.role === 'DRIVER') {
        const vehicle = await prisma.vehicle.findFirst({
          where: {
            driverId: req.user!.id,
            areaId: stop.schedule.areaId,
            isActive: true,
          },
          select: { id: true },
        });
        if (!vehicle) {
          return res.status(403).json({
            success: false,
            error: { code: 'FORBIDDEN', message: 'You do not drive this route' },
          });
        }
      }

      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);

      const visit = await prisma.routeStopVisit.upsert({
        where: {
          stopId_driverId_visitDate: {
            stopId,
            driverId: req.user!.id,
            visitDate: today,
          },
        },
        update: {},
        create: {
          stopId,
          driverId: req.user!.id,
          visitDate: today,
        },
      });

      res.json({
        success: true,
        data: {
          id: visit.id,
          stopId: visit.stopId,
          visitedAt: visit.visitedAt,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * DELETE /api/v1/routes/me/stops/:stopId/arrive
 * Reverses an arrival recorded today for the signed-in driver.
 * Idempotent — returns success even if no visit existed.
 */
driverRoutesRouter.delete(
  '/me/stops/:stopId/arrive',
  requireAuth,
  requireRole('DRIVER', 'ADMIN'),
  async (req, res, next) => {
    try {
      const { stopId } = z.object({ stopId: z.string().uuid() }).parse(req.params);

      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);

      const deleted = await prisma.routeStopVisit.deleteMany({
        where: {
          stopId,
          driverId: req.user!.id,
          visitDate: today,
        },
      });

      res.json({
        success: true,
        data: { removed: deleted.count, stopId },
      });
    } catch (err) {
      next(err);
    }
  },
);