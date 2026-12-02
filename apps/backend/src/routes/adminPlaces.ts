
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const adminPlacesRouter = Router();

adminPlacesRouter.use(requireAuth, requireRole('ADMIN'));

const placeSchema = z.object({
  name: z.string().trim().min(2).max(150),
  areaId: z.string().uuid(),
  address: z.string().trim().max(500).optional().nullable(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  locationSource: z.enum(['MAP_PIN', 'MANUAL', 'GEOCODING']),
});

adminPlacesRouter.get('/', async (req, res, next) => {
  try {
    const query = z.object({
      q: z.string().max(100).optional(),
      areaId: z.string().uuid().optional(),
    }).parse(req.query);

    const places = await prisma.place.findMany({
      where: {
        ...(query.areaId ? { areaId: query.areaId } : {}),
        ...(query.q?.trim()
          ? { name: { contains: query.q.trim(), mode: 'insensitive' as const } }
          : {}),
      },
      include: {
        area: { select: { id: true, name: true } },
      },
      orderBy: { name: 'asc' },
    });

    res.json({ success: true, data: places });
  } catch (err) {
    next(err);
  }
});

adminPlacesRouter.post('/', async (req, res, next) => {
  try {
    const data = placeSchema.parse(req.body);

    const area = await prisma.area.findUnique({
      where: { id: data.areaId },
    });

    if (!area) {
      return res.status(404).json({
        success: false,
        error: { code: 'AREA_NOT_FOUND', message: 'Area not found' },
      });
    }

    const existing = await prisma.place.findUnique({
      where: { name: data.name },
    });

    if (existing) {
      return res.status(409).json({
        success: false,
        error: { code: 'NAME_TAKEN', message: 'A place with this name already exists' },
      });
    }

    const place = await prisma.place.create({
      data: {
        name: data.name,
        areaId: data.areaId,
        address: data.address || null,
        latitude: data.latitude,
        longitude: data.longitude,
        locationSource: data.locationSource,
        locationStatus: data.locationSource === 'GEOCODING' ? 'PENDING' : 'VERIFIED',
        verifiedAt: data.locationSource === 'GEOCODING' ? null : new Date(),
      },
      include: {
        area: { select: { id: true, name: true } },
      },
    });

    res.status(201).json({ success: true, data: place });
  } catch (err) {
    next(err);
  }
});

adminPlacesRouter.patch('/:id', async (req, res, next) => {
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const data = placeSchema.partial().parse(req.body);

    const existing = await prisma.place.findUnique({ where: { id } });

    if (!existing) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Pickup location not found' },
      });
    }

    if (data.areaId) {
      const area = await prisma.area.findUnique({
        where: { id: data.areaId },
      });

      if (!area) {
        return res.status(404).json({
          success: false,
          error: { code: 'AREA_NOT_FOUND', message: 'Area not found' },
        });
      }
    }

    if (data.name && data.name !== existing.name) {
      const duplicate = await prisma.place.findUnique({
        where: { name: data.name },
      });

      if (duplicate) {
        return res.status(409).json({
          success: false,
          error: { code: 'NAME_TAKEN', message: 'A place with this name already exists' },
        });
      }
    }

    const coordinatesChanged =
      data.latitude !== undefined || data.longitude !== undefined;

    const place = await prisma.place.update({
      where: { id },
      data: {
        ...data,
        ...(coordinatesChanged && !data.locationSource
          ? {
              locationSource: 'MANUAL',
              locationStatus: 'VERIFIED',
              verifiedAt: new Date(),
            }
          : {}),
        ...(data.locationSource === 'GEOCODING'
          ? { locationStatus: 'PENDING', verifiedAt: null }
          : {}),
        ...(data.locationSource && data.locationSource !== 'GEOCODING'
          ? { locationStatus: 'VERIFIED', verifiedAt: new Date() }
          : {}),
      },
      include: {
        area: { select: { id: true, name: true } },
      },
    });

    res.json({ success: true, data: place });
  } catch (err) {
    next(err);
  }
});

adminPlacesRouter.patch('/:id/verify', async (req, res, next) => {
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);

    const place = await prisma.place.findUnique({ where: { id } });

    if (!place || place.latitude === null || place.longitude === null) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_LOCATION', message: 'Location coordinates are required' },
      });
    }

    const updated = await prisma.place.update({
      where: { id },
      data: {
        locationStatus: 'VERIFIED',
        locationSource: 'MAP_PIN',
        verifiedAt: new Date(),
      },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

adminPlacesRouter.delete('/:id', async (req, res, next) => {
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);

    const place = await prisma.place.findUnique({
      where: { id },
      include: {
        _count: {
          select: { routeStops: true, citizenProfiles: true },
        },
      },
    });

    if (!place) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Pickup location not found' },
      });
    }

    if (place._count.routeStops > 0 || place._count.citizenProfiles > 0) {
      return res.status(409).json({
        success: false,
        error: {
          code: 'PLACE_IN_USE',
          message: 'This location is assigned to routes or citizen profiles and cannot be deleted.',
        },
      });
    }

    await prisma.place.delete({ where: { id } });

    res.json({ success: true, data: { id } });
  } catch (err) {
    next(err);
  }
});
