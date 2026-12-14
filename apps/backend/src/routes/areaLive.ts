import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";

export const areaLiveRouter = Router();

const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

// A ping is considered "live" if it's this fresh
const LIVE_THRESHOLD_MS = 30_000;

/**
 * GET /api/v1/areas/:id/live-vehicle
 *
 * Returns the current vehicle assigned to the given area, its latest location,
 * and today's schedule. Citizens can call this to see the truck on a map.
 *
 * Authorization:
 *   - CITIZEN: must belong to this area (or have no area yet — gets limited data)
 *   - DRIVER: must have a vehicle in this area
 *   - ADMIN: unrestricted
 *
 * Response always includes:
 *   - area: { id, name }
 *   - scheduledToday: boolean
 *   - schedule: { startTime, dayName } | null
 *   - vehicle: { id, plateNumber, name } | null
 *   - location: { latitude, longitude, speed, heading, recordedAt } | null
 *   - isLive: boolean (location exists AND recordedAt < 30s ago)
 */
areaLiveRouter.get("/:id/live-vehicle", requireAuth, async (req, res, next) => {
  try {
    const areaId = String(req.params.id);
    const user = req.user!;

    // 1. Load area
    const area = await prisma.area.findUnique({
      where: { id: areaId },
      select: { id: true, name: true, isActive: true },
    });
    if (!area) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Area not found" },
      });
    }

    // 2. Authorization
    if (user.role === "CITIZEN") {
      const profile = await prisma.citizenProfile.findUnique({
        where: { userId: user.id },
        select: { areaId: true },
      });
      // Citizen can only see their own area. If they have no area, deny.
      if (!profile?.areaId || profile.areaId !== areaId) {
        return res.status(403).json({
          success: false,
          error: {
            code: "FORBIDDEN",
            message: "You are not registered to this area",
          },
        });
      }
    } else if (user.role === "DRIVER") {
      const vehicle = await prisma.vehicle.findFirst({
        where: { driverId: user.id, areaId, isActive: true },
        select: { id: true },
      });
      if (!vehicle) {
        return res.status(403).json({
          success: false,
          error: {
            code: "FORBIDDEN",
            message: "You do not drive in this area",
          },
        });
      }
    }
    // ADMIN: allowed

    // 3. Today's schedule (CollectionSchedule — what the citizen app reads)
    const todayDow = new Date().getDay();
    const schedule = await prisma.collectionSchedule.findFirst({
      where: { areaId, dayOfWeek: todayDow },
      select: { dayOfWeek: true, startTime: true },
    });

    // 4. Today's route with ordered stops
    const routeSchedule = await prisma.routeSchedule.findUnique({
      where: {
        areaId_dayOfWeek: {
          areaId,
          dayOfWeek: todayDow,
        },
      },
      select: {
        startTime: true,
        stops: {
          orderBy: { order: "asc" },
          select: {
            id: true,
            order: true,
            place: {
              select: {
                id: true,
                name: true,
                latitude: true,
                longitude: true,
                locationStatus: true,
              },
            },
          },
        },
      },
    });

    const routeStops = (routeSchedule?.stops ?? [])
      .filter(
        (stop) =>
          stop.place.latitude !== null &&
          stop.place.longitude !== null &&
          Number.isFinite(stop.place.latitude) &&
          Number.isFinite(stop.place.longitude),
      )
      .map((stop) => ({
        id: stop.id,
        order: stop.order,
        place: stop.place,
      }));

    // 4. Find the vehicle belonging to an active trip in this area
    const activeTrip = await prisma.vehicleTrip.findFirst({
      where: {
        areaId,
        endedAt: null,
        vehicle: { isActive: true },
      },
      orderBy: { startedAt: "desc" },
      include: {
        vehicle: {
          select: {
            id: true,
            plateNumber: true,
            name: true,
          },
        },
      },
    });

    const vehicle = activeTrip?.vehicle ?? null;

    // 5. Latest location ping
    let location: {
      latitude: number;
      longitude: number;
      speed: number | null;
      heading: number | null;
      recordedAt: Date;
    } | null = null;

    if (vehicle) {
      location = await prisma.vehicleLocation.findFirst({
        where: {
          vehicleId: vehicle.id,
          recordedAt: { gte: activeTrip!.startedAt },
        },
        orderBy: { recordedAt: "desc" },
        select: {
          latitude: true,
          longitude: true,
          speed: true,
          heading: true,
          recordedAt: true,
        },
      });
    }

    const isLive =
      !!activeTrip &&
      !!location &&
      Date.now() - location.recordedAt.getTime() >= 0 &&
      Date.now() - location.recordedAt.getTime() < LIVE_THRESHOLD_MS;

    res.json({
      success: true,
      data: {
        area: { id: area.id, name: area.name },
        scheduledToday: !!schedule,
        schedule: schedule
          ? { startTime: schedule.startTime, dayName: DAY_NAMES[todayDow] }
          : null,

        route:
          activeTrip && routeSchedule
            ? {
                startTime: routeSchedule.startTime,
                stops: routeStops,
              }
            : null,

        vehicle,
        location,
        isLive,
        fetchedAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});
