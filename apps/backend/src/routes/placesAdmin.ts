import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';

export const placesAdminRouter = Router();
const uuid = z.string().uuid();
const locationName = z.string().trim().min(1).max(120);
const createSchema = z.object({ areaId: uuid, name: locationName }).strict();
const renameSchema = z.object({ name: locationName }).strict();
const listSchema = z.object({
  areaId: uuid,
  page: z.coerce.number().int().min(1).max(100000).default(1),
}).strict();
const pageSize = 25;
const selection = {
  id: true, name: true, areaId: true,
  _count: { select: { wasteBins: true, routeStops: true, citizenProfiles: true } },
} as const;

placesAdminRouter.use(requireAuth, requireRole('ADMIN'), async (req, _res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { role: true, isActive: true },
    });
    if (!user?.isActive || user.role !== 'ADMIN') {
      throw new HttpError(403, 'Admin access is required.', 'FORBIDDEN');
    }
    next();
  } catch (err) { next(err); }
});

const duplicate = () => new HttpError(
  409, 'A place with this name already exists. Use a distinct, descriptive name for another location.', 'PLACE_NAME_TAKEN',
);
function writeError(err: unknown) {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    if (err.code === 'P2002') return duplicate();
    if (err.code === 'P2034') return new HttpError(409, 'The location changed concurrently. Refresh and retry.', 'PLACE_WRITE_CONFLICT');
    if (err.code === 'P2025' || err.code === 'P2003') return new HttpError(409, 'The area or location changed. Refresh and retry.', 'PLACE_WRITE_CONFLICT');
  }
  return err;
}

// Admin-only paginated listing. Keep the existing public place search unchanged.
placesAdminRouter.get('/', async (req, res, next) => {
  try {
    const { areaId, page } = listSchema.parse(req.query);
    const where = { areaId };
    const [items, total] = await Promise.all([
      prisma.place.findMany({ where, select: selection, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
      prisma.place.count({ where }),
    ]);
    res.json({ success: true, data: { items, total, page, pageSize } });
  } catch (err) { next(err); }
});

placesAdminRouter.post('/', async (req, res, next) => {
  try {
    const { areaId, name } = createSchema.parse(req.body);
    const place = await prisma.$transaction(async (tx) => {
      const area = await tx.area.findFirst({ where: { id: areaId, isActive: true }, select: { id: true } });
      if (!area) throw new HttpError(400, 'Select an active area.', 'INVALID_AREA');
      // The existing database schema has globally unique place names.
      const existing = await tx.place.findFirst({ where: { name: { equals: name, mode: 'insensitive' } }, select: { id: true } });
      if (existing) throw duplicate();
      return tx.place.create({ data: { areaId, name }, select: selection });
    }, { isolationLevel: 'Serializable' });
    res.status(201).json({ success: true, data: place });
  } catch (err) { next(writeError(err)); }
});

// Renaming never changes a location ID or its area, so associations remain intact.
placesAdminRouter.patch('/:id', async (req, res, next) => {
  try {
    const id = uuid.parse(req.params.id);
    const { name } = renameSchema.parse(req.body);
    const place = await prisma.$transaction(async (tx) => {
      const before = await tx.place.findUnique({ where: { id }, select: { id: true } });
      if (!before) throw new HttpError(404, 'Location not found.', 'NOT_FOUND');
      const existing = await tx.place.findFirst({
        where: { id: { not: id }, name: { equals: name, mode: 'insensitive' } }, select: { id: true },
      });
      if (existing) throw duplicate();
      return tx.place.update({ where: { id }, data: { name }, select: selection });
    }, { isolationLevel: 'Serializable' });
    res.json({ success: true, data: place });
  } catch (err) { next(writeError(err)); }
});
