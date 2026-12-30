import { Router } from 'express';
import multer from 'multer';
import { MAX_BIN_PHOTOS, MAX_PHOTO_BYTES, normalizeBinPhoto } from '../services/binPhotoEvidence.js';
import QRCode from 'qrcode';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { env } from '../config/env.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import {
  areaCodePrefix, nextBinCode, reportUrl, canTransition, createReportLimiter,
  createBinSchema, submitReportSchema, updateStatusSchema, REPORT_STATUSES, ISSUE_TYPES,
} from '../services/binReporting.js';

export const binPublicRouter = Router();
export const binAdminRouter = Router();
const limitReport = createReportLimiter();
const uuid = z.string().uuid();
const pageQuery = z.object({
  areaId: uuid.optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
const binSelection = {
  id: true, code: true, landmark: true, wasteType: true, isActive: true, latitude: true, longitude: true,
  area: { select: { id: true, name: true, isActive: true } },
  place: { select: { id: true, name: true } },
} as const;
const publicSelection = {
  code: true, landmark: true, wasteType: true,
  area: { select: { name: true } },
  place: { select: { name: true } },
} as const;
const photoSelect = { id: true, position: true, width: true, height: true, byteSize: true, createdAt: true } as const;
const photoDetails = { select: photoSelect, orderBy: { position: 'asc' as const } };
const uploadPhotos = multer({
  storage: multer.memoryStorage(),
  limits: { files: MAX_BIN_PHOTOS, fileSize: MAX_PHOTO_BYTES, fields: 2, fieldSize: 4096, fieldNameSize: 32, parts: 6 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype !== 'image/png') return cb(new HttpError(400, 'Use the report form to prepare your photos.', 'INVALID_BIN_PHOTO'));
    cb(null, true);
  },
}).array('photos', MAX_BIN_PHOTOS);

const publicError = () => new HttpError(404, 'This bin is unavailable or no longer registered.', 'BIN_UNAVAILABLE');

binPublicRouter.get('/:publicId', async (req, res, next) => {
  try {
    const publicId = uuid.parse(req.params.publicId);
    const bin = await prisma.wasteBin.findFirst({
      where: { publicId, isActive: true, area: { isActive: true } },
      select: publicSelection,
    });
    if (!bin) throw publicError();
    res.set('Cache-Control', 'no-store').json({ success: true, data: bin });
  } catch (err) { next(err); }
});

// Limit anonymous requests before reading multipart data. Keep concurrent uploads bounded.
let activeUploads = 0;
binPublicRouter.post('/:publicId/reports', (req, res, next) => {
  try {
    uuid.parse(req.params.publicId);
    const retryAfter = limitReport(req.ip ?? 'unknown');
    if (retryAfter) {
      res.set('Retry-After', String(retryAfter));
      throw new HttpError(429, 'Too many reports. Please try again later.', 'REPORT_RATE_LIMIT');
    }
    if (!req.is('multipart/form-data')) return next();
    if (activeUploads >= 4) {
      res.set('Retry-After', '10');
      throw new HttpError(503, 'Photo upload service is busy. Try again shortly.', 'UPLOAD_BUSY');
    }
    activeUploads++;
    // Release on either response completion or client disconnect, exactly once.
    let released = false;
    const release = () => { if (!released) { released = true; activeUploads--; } };
    res.once('finish', release);
    res.once('close', release);
    uploadPhotos(req, res, (err: unknown) => {
      if (err) {
        if (err instanceof multer.MulterError) {
          const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
          return next(new HttpError(status, 'Attach up to 3 photos, each no larger than 4 MB.', 'PHOTO_UPLOAD_LIMIT'));
        }
        return next(err instanceof HttpError ? err : new HttpError(400, 'Invalid photo upload.', 'INVALID_PHOTO_UPLOAD'));
      }
      next();
    });
  } catch (err) { next(err); }
}, async (req, res, next) => {
  try {
    const publicId = uuid.parse(req.params.publicId);
    const body = submitReportSchema.parse(req.body);
    const files = Array.isArray(req.files) ? req.files : [];
    const photos = files.map((file, position) => ({ ...normalizeBinPhoto(file.buffer), position }));
    const report = await prisma.$transaction(async tx => {
      const bin = await tx.wasteBin.findFirst({
        where: { publicId, isActive: true, area: { isActive: true } }, select: { id: true },
      });
      if (!bin) throw publicError();
      return tx.binReport.create({
        data: {
          binId: bin.id, issueType: body.issueType, description: body.description || null,
          history: { create: { newStatus: 'PENDING' } },
          ...(photos.length ? { photos: { create: photos } } : {}),
        },
        select: { id: true, status: true, createdAt: true },
      });
    });
    res.status(201).json({ success: true, data: report });
  } catch (err) { next(err); }
});

binAdminRouter.use(requireAuth, requireRole('ADMIN'), async (req, _res, next) => {
  // Do not allow deactivated admins or stale tokens with a removed admin role.
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user!.id }, select: { role: true, isActive: true } });
    if (!user?.isActive || user.role !== 'ADMIN') throw new HttpError(403, 'Admin access is required.', 'FORBIDDEN');
    next();
  } catch (err) { next(err); }
});

binAdminRouter.get('/overview', async (req, res, next) => {
  try {
    const { areaId } = z.object({ areaId: uuid.optional() }).parse(req.query);
    const binWhere = areaId ? { areaId } : {};
    const reportWhere = { bin: binWhere };
    const [totalBins, activeBins, reportCounts] = await Promise.all([
      prisma.wasteBin.count({ where: binWhere }),
      prisma.wasteBin.count({ where: { ...binWhere, isActive: true, area: { isActive: true } } }),
      prisma.binReport.groupBy({ by: ['status'], where: reportWhere, _count: { _all: true } }),
    ]);
    const statusCounts = Object.fromEntries(REPORT_STATUSES.map(s => [s, 0])) as Record<typeof REPORT_STATUSES[number], number>;
    for (const row of reportCounts) statusCounts[row.status] = row._count._all;
    res.json({ success: true, data: { totalBins, activeBins, statusCounts } });
  } catch (err) { next(err); }
});

binAdminRouter.get('/', async (req, res, next) => {
  try {
    const { areaId, page, pageSize } = pageQuery.parse(req.query);
    const where = areaId ? { areaId } : {};
    const [items, total] = await Promise.all([
      prisma.wasteBin.findMany({
        where, select: { ...binSelection, _count: { select: { reports: { where: { status: { in: ['PENDING', 'IN_PROGRESS'] } } } } } },
        orderBy: [{ area: { name: 'asc' } }, { code: 'asc' }],
        skip: (page - 1) * pageSize, take: pageSize,
      }),
      prisma.wasteBin.count({ where }),
    ]);
    res.json({ success: true, data: { items, total, page, pageSize } });
  } catch (err) { next(err); }
});

binAdminRouter.post('/', async (req, res, next) => {
  try {
    const data = createBinSchema.parse(req.body);
    const area = await prisma.area.findFirst({ where: { id: data.areaId, isActive: true }, select: { name: true } });
    if (!area) throw new HttpError(400, 'Select an active area.', 'INVALID_AREA');
    if (data.placeId) {
      const place = await prisma.place.findFirst({ where: { id: data.placeId, areaId: data.areaId }, select: { id: true } });
      if (!place) throw new HttpError(400, 'The selected place does not belong to this area.', 'INVALID_PLACE');
    }
    const prefix = areaCodePrefix(area.name);
    // Unique constraint + retries protects concurrent registrations and shared prefixes.
    for (let attempt = 0; attempt < 5; attempt++) {
      const codes = await prisma.wasteBin.findMany({ where: { code: { startsWith: prefix + '-' } }, select: { code: true } });
      try {
        const bin = await prisma.wasteBin.create({
          data: { ...data, code: nextBinCode(prefix, codes.map(b => b.code)) },
          select: binSelection,
        });
        res.status(201).json({ success: true, data: bin });
        return;
      } catch (err) {
        if (!(typeof err === 'object' && err !== null && 'code' in err && err.code === 'P2002')) throw err;
      }
    }
    throw new HttpError(409, 'Another registration is in progress. Please retry.', 'BIN_CODE_CONFLICT');
  } catch (err) { next(err); }
});

binAdminRouter.get('/reports', async (req, res, next) => {
  try {
    const { areaId, page, pageSize, status, issueType, binId } = pageQuery.extend({
      binId: uuid.optional(), status: z.enum(REPORT_STATUSES).optional(), issueType: z.enum(ISSUE_TYPES).optional(),
    }).parse(req.query);
    const where = { ...(areaId ? { bin: { areaId } } : {}), ...(binId ? { binId } : {}), ...(status ? { status } : {}), ...(issueType ? { issueType } : {}) };
    const [items, total] = await Promise.all([
      prisma.binReport.findMany({
        where, include: { bin: { select: binSelection }, _count: { select: { photos: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize,
      }),
      prisma.binReport.count({ where }),
    ]);
    res.json({ success: true, data: { items, total, page, pageSize } });
  } catch (err) { next(err); }
});

binAdminRouter.get('/reports/:id', async (req, res, next) => {
  try {
    const id = uuid.parse(req.params.id);
    const report = await prisma.binReport.findUnique({
      where: { id }, include: { bin: { select: binSelection }, history: { orderBy: [{ changedAt: 'asc' }, { id: 'asc' }] }, photos: photoDetails },
    });
    if (!report) throw new HttpError(404, 'Report not found.', 'NOT_FOUND');
    res.json({ success: true, data: report });
  } catch (err) { next(err); }
});

// Photo bytes are deliberately excluded from every list/detail query.
binAdminRouter.get('/reports/:id/photos/:photoId', async (req, res, next) => {
  try {
    const reportId = uuid.parse(req.params.id);
    const photoId = uuid.parse(req.params.photoId);
    const photo = await prisma.binReportPhoto.findFirst({
      where: { id: photoId, reportId }, select: { content: true },
    });
    if (!photo) throw new HttpError(404, 'Photo not found.', 'NOT_FOUND');
    res.set({
      'Content-Type': 'image/png',
      'Content-Disposition': 'inline; filename="bin-evidence.png"',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
    }).send(Buffer.from(photo.content));
  } catch (err) { next(err); }
});

binAdminRouter.patch('/reports/:id/status', async (req, res, next) => {
  try {
    const id = uuid.parse(req.params.id);
    const { expectedStatus, status, remarks } = updateStatusSchema.parse(req.body);
    if (!canTransition(expectedStatus, status)) throw new HttpError(400, 'This status change is not allowed.', 'INVALID_TRANSITION');
    const updated = await prisma.$transaction(async tx => {
      const existing = await tx.binReport.findUnique({ where: { id }, select: { status: true } });
      if (!existing) throw new HttpError(404, 'Report not found.', 'NOT_FOUND');
      const result = await tx.binReport.updateMany({
        where: { id, status: expectedStatus }, data: { status, resolvedAt: status === 'RESOLVED' ? new Date() : null },
      });
      if (!result.count) throw new HttpError(409, 'Report status has changed. Refresh and try again.', 'STATUS_CONFLICT');
      await tx.binReportHistory.create({
        data: { reportId: id, previousStatus: expectedStatus, newStatus: status, changedBy: req.user!.id, remarks: remarks || null },
      });
      return tx.binReport.findUniqueOrThrow({ where: { id }, include: { bin: { select: binSelection }, history: { orderBy: [{ changedAt: 'asc' }, { id: 'asc' }] }, photos: photoDetails } });
    });
    res.json({ success: true, data: updated });
  } catch (err) { next(err); }
});

binAdminRouter.patch('/:id', async (req, res, next) => {
  try {
    const id = uuid.parse(req.params.id);
    const { isActive } = z.object({ isActive: z.boolean() }).strict().parse(req.body);
    const existing = await prisma.wasteBin.findUnique({ where: { id }, select: { area: { select: { isActive: true } } } });
    if (!existing) throw new HttpError(404, 'Bin not found.', 'NOT_FOUND');
    if (isActive && !existing.area.isActive) throw new HttpError(400, 'The area must be active before enabling this bin.', 'INVALID_AREA');
    const bin = await prisma.wasteBin.update({ where: { id }, data: { isActive }, select: binSelection });
    res.json({ success: true, data: bin });
  } catch (err) { next(err); }
});

binAdminRouter.get('/:id/qr', async (req, res, next) => {
  try {
    const id = uuid.parse(req.params.id);
    const bin = await prisma.wasteBin.findUnique({ where: { id }, select: { ...binSelection, publicId: true } });
    if (!bin) throw new HttpError(404, 'Bin not found.', 'NOT_FOUND');
    if (!env.PUBLIC_REPORT_BASE_URL || (env.isProd && !env.PUBLIC_REPORT_BASE_URL.startsWith('https://'))) {
      throw new HttpError(503, 'Configure PUBLIC_REPORT_BASE_URL (HTTPS in production) before printing QR labels.', 'QR_URL_NOT_CONFIGURED');
    }
    const url = reportUrl(env.PUBLIC_REPORT_BASE_URL, bin.publicId);
    const qrImage = await QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 4, width: 512 });
    res.json({ success: true, data: { code: bin.code, area: bin.area.name, place: bin.place?.name ?? null, landmark: bin.landmark, url, qrImage } });
  } catch (err) { next(err); }
});
