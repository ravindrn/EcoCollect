import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { refreshMonthlyForecast, WasteAiError, readWasteForecast } from '../services/wasteAiService.js';

export const adminRouter = Router();

// ---------------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------------

adminRouter.get(
  '/stats',
  requireAuth,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      const now = new Date();
      const thirtyDaysAgo = new Date(now);
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 29);
      thirtyDaysAgo.setHours(0, 0, 0, 0);

      const [
        totalUsers, citizens, drivers, admins, activeUsers,
        totalComplaints, complaintsByStatus, complaintsByCategory,
        totalAnnouncements, publishedAnnouncements, totalVehicles,
        recentComplaints, last30Days,
      ] = await Promise.all([
        prisma.user.count(),
        prisma.user.count({ where: { role: 'CITIZEN' } }),
        prisma.user.count({ where: { role: 'DRIVER' } }),
        prisma.user.count({ where: { role: 'ADMIN' } }),
        prisma.user.count({ where: { isActive: true } }),
        prisma.complaint.count(),
        prisma.complaint.groupBy({ by: ['status'], _count: { _all: true } }),
        prisma.complaint.groupBy({ by: ['category'], _count: { _all: true } }),
        prisma.announcement.count(),
        prisma.announcement.count({ where: { status: 'PUBLISHED' } }),
        prisma.vehicle.count({ where: { isActive: true } }),
        prisma.complaint.findMany({
          orderBy: { createdAt: 'desc' },
          take: 5,
          include: {
            user: {
              select: { id: true, email: true, citizenProfile: { select: { fullName: true } } },
            },
          },
        }),
        prisma.complaint.findMany({
          where: { createdAt: { gte: thirtyDaysAgo } },
          select: { createdAt: true },
        }),
      ]);

      const statusMap: Record<string, number> = {};
      for (const row of complaintsByStatus) statusMap[row.status] = row._count._all;
      const categoryMap: Record<string, number> = {};
      for (const row of complaintsByCategory) categoryMap[row.category] = row._count._all;

      const perDayBuckets: Record<string, number> = {};
      for (let i = 0; i < 30; i++) {
        const d = new Date(thirtyDaysAgo);
        d.setDate(thirtyDaysAgo.getDate() + i);
        perDayBuckets[d.toISOString().slice(0, 10)] = 0;
      }
      for (const c of last30Days) {
        const key = c.createdAt.toISOString().slice(0, 10);
        if (key in perDayBuckets) perDayBuckets[key]! += 1;
      }

      res.json({
        success: true,
        data: {
          users: { total: totalUsers, citizens, drivers, admins, active: activeUsers },
          complaints: {
            total: totalComplaints,
            pending: statusMap.PENDING ?? 0,
            open: statusMap.OPEN ?? 0,
            inProgress: statusMap.IN_PROGRESS ?? 0,
            resolved: statusMap.RESOLVED ?? 0,
            rejected: statusMap.REJECTED ?? 0,
          },
          announcements: { total: totalAnnouncements, published: publishedAnnouncements },
          vehicles: { active: totalVehicles },
          complaintsByStatus: Object.entries(statusMap).map(([status, count]) => ({ status, count })),
          complaintsByCategory: Object.entries(categoryMap).map(([category, count]) => ({ category, count })),
          complaintsPerDay: Object.entries(perDayBuckets).map(([date, count]) => ({ date, count })),
          recentComplaints: recentComplaints.map((c) => ({
            id: c.id, title: c.title, status: c.status, category: c.category,
            createdAt: c.createdAt, isAnonymous: c.isAnonymous,
            reporterName: c.user?.citizenProfile?.fullName ?? null,
            reporterEmail: c.user?.email ?? null,
          })),
          generatedAt: now.toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// Users management
// ---------------------------------------------------------------------------

const usersQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().max(120).optional(),
  role: z.enum(['CITIZEN', 'DRIVER', 'ADMIN']).optional(),
});

adminRouter.get('/users', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = usersQuerySchema.safeParse(req.query);
    if (!parsed.success) throw parsed.error;
    const { page, pageSize, q, role } = parsed.data;
    const where: any = {};
    if (role) where.role = role;
    if (q && q.trim()) {
      const term = q.trim();
      where.OR = [
        { email: { contains: term, mode: 'insensitive' } },
        { citizenProfile: { is: { fullName: { contains: term, mode: 'insensitive' } } } },
      ];
    }
    const [items, total] = await Promise.all([
      prisma.user.findMany({
        where, orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize, take: pageSize,
        include: { citizenProfile: true },
      }),
      prisma.user.count({ where }),
    ]);
    res.json({
      success: true,
      data: {
        items: items.map((u) => ({
          id: u.id, email: u.email, role: u.role, isActive: u.isActive,
          createdAt: u.createdAt,
          fullName: u.citizenProfile?.fullName ?? null,
          phone: u.citizenProfile?.phone ?? null,
          wardDivision: u.citizenProfile?.wardDivision ?? null,
        })),
        meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
      },
    });
  } catch (err) { next(err); }
});

adminRouter.patch('/users/:id/status', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const paramsParsed = z.object({ id: z.string().uuid() }).safeParse(req.params);
    if (!paramsParsed.success) throw paramsParsed.error;
    const bodyParsed = z.object({ isActive: z.boolean() }).safeParse(req.body);
    if (!bodyParsed.success) throw bodyParsed.error;
    const user = await prisma.user.findUnique({ where: { id: paramsParsed.data.id } });
    if (!user) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'User not found' } });
    if (req.user?.id === user.id)
      return res.status(400).json({ success: false, error: { code: 'CANNOT_DEACTIVATE_SELF', message: 'You cannot deactivate your own account' } });
    const updated = await prisma.user.update({ where: { id: user.id }, data: { isActive: bodyParsed.data.isActive } });
    res.json({ success: true, data: { id: updated.id, email: updated.email, role: updated.role, isActive: updated.isActive } });
  } catch (err) { next(err); }
});

const createUserSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(8).max(100),
  role: z.enum(['CITIZEN', 'DRIVER', 'ADMIN']),
  fullName: z.string().min(1).max(120),
  phone: z.string().regex(/^(\+94|0)[0-9]{9}$/, 'Enter a valid Sri Lankan phone number').optional(),
  wardDivision: z.string().max(120).optional(),
  areaId: z.string().uuid().optional(),
});

adminRouter.post('/users', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) throw parsed.error;
    const { email, password, role, fullName, phone, wardDivision, areaId } = parsed.data;
    const normalizedEmail = email.toLowerCase().trim();
    const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existing)
      return res.status(409).json({ success: false, error: { code: 'EMAIL_TAKEN', message: 'A user with this email already exists' } });
    const { hashPassword } = await import('../lib/password.js');
    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        passwordHash,
        role,
        ...(role === 'CITIZEN'
          ? { citizenProfile: { create: { fullName: fullName.trim(), phone: phone?.trim() ?? null, wardDivision: wardDivision?.trim() ?? null, ...(areaId ? { areaId }: {}) } } }
          : {}),
      },
      include: { citizenProfile: true },
    });
    res.status(201).json({
      success: true,
      data: {
        id: user.id, email: user.email, role: user.role, isActive: user.isActive,
        createdAt: user.createdAt,
        fullName: user.citizenProfile?.fullName ?? null,
        phone: user.citizenProfile?.phone ?? null,
        wardDivision: user.citizenProfile?.wardDivision ?? null,
      },
    });
  } catch (err) { next(err); }
});

const updateUserSchema = z.object({
  email: z.string().email().max(255).optional(),
  role: z.enum(['CITIZEN', 'DRIVER', 'ADMIN']).optional(),
  fullName: z.string().min(1).max(120).optional(),
  phone: z.string().regex(/^(\+94|0)[0-9]{9}$/, 'Enter a valid Sri Lankan phone number').optional().or(z.literal('')),
  wardDivision: z.string().max(120).optional().or(z.literal('')),
});

adminRouter.patch('/users/:id', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const paramsParsed = z.object({ id: z.string().uuid() }).safeParse(req.params);
    if (!paramsParsed.success) throw paramsParsed.error;
    const bodyParsed = updateUserSchema.safeParse(req.body);
    if (!bodyParsed.success) throw bodyParsed.error;
    const { id } = paramsParsed.data;
    const { email, role, fullName, phone, wardDivision } = bodyParsed.data;
    const user = await prisma.user.findUnique({ where: { id }, include: { citizenProfile: true } });
    if (!user) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'User not found' } });
    if (email && email.toLowerCase().trim() !== user.email) {
      const taken = await prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
      if (taken)
        return res.status(409).json({ success: false, error: { code: 'EMAIL_TAKEN', message: 'Email already in use' } });
    }
    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id },
        data: { ...(email ? { email: email.toLowerCase().trim() } : {}), ...(role ? { role } : {}) },
      });
      if (fullName !== undefined || phone !== undefined || wardDivision !== undefined) {
        if (user.citizenProfile) {
          await tx.citizenProfile.update({
            where: { userId: id },
            data: {
              ...(fullName !== undefined ? { fullName } : {}),
              ...(phone !== undefined ? { phone: phone === '' ? null : phone } : {}),
              ...(wardDivision !== undefined ? { wardDivision: wardDivision === '' ? null : wardDivision } : {}),
            },
          });
        } else if (u.role === 'CITIZEN' && fullName) {
          await tx.citizenProfile.create({
            data: { userId: id, fullName, phone: phone && phone !== '' ? phone : null, wardDivision: wardDivision && wardDivision !== '' ? wardDivision : null },
          });
        }
      }
      return tx.user.findUnique({ where: { id }, include: { citizenProfile: true } });
    });
    if (!updated) throw new Error('Update failed');
    res.json({
      success: true,
      data: {
        id: updated.id, email: updated.email, role: updated.role, isActive: updated.isActive,
        createdAt: updated.createdAt,
        fullName: updated.citizenProfile?.fullName ?? null,
        phone: updated.citizenProfile?.phone ?? null,
        wardDivision: updated.citizenProfile?.wardDivision ?? null,
      },
    });
  } catch (err) { next(err); }
});

adminRouter.delete('/users/:id', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const paramsParsed = z.object({ id: z.string().uuid() }).safeParse(req.params);
    if (!paramsParsed.success) throw paramsParsed.error;
    const { id } = paramsParsed.data;
    if (req.user?.id === id)
      return res.status(400).json({ success: false, error: { code: 'CANNOT_DELETE_SELF', message: 'You cannot delete your own account' } });
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'User not found' } });
    await prisma.user.delete({ where: { id } });
    res.json({ success: true, data: { id } });
  } catch (err) { next(err); }
});

// Waste forecasting integration
const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const quantity = z.number().finite().nonnegative();
const metadata = z.object({
  run_id: z.number().int().positive(), forecast_is_current: z.boolean(),
  refresh_required: z.boolean(), version_status: z.enum(['current', 'outdated', 'legacy']),
  warnings: z.array(z.string()),
}).passthrough();
const dailySchema = metadata.extend({ predictions: z.array(z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), predicted_kg: quantity,
  working_day: z.union([z.literal(0), z.literal(1)]), unit: z.literal('kg'),
})).length(7) });
const monthlySchema = metadata.extend({ forecast_month: monthSchema, expected_forecast_month: monthSchema,
  predictions: z.array(z.object({ category: z.enum(['deg_loads', 'nondeg_loads']),
    predicted_loads: quantity, selected_method: z.string(), actual_method: z.string(), unit: z.literal('loads'),
  })).length(2).refine(rows => new Set(rows.map(r => r.category)).size === 2),
});
const accuracySchema = z.object({ status: z.enum(['insufficient_data', 'evaluated']), matched_days: z.number().int().nonnegative(),
  metrics: z.object({ MAE_kg: quantity.nullable(), RMSE_kg: quantity.nullable(), WAPE_percent: quantity.nullable() }),
  comparisons: z.array(z.object({ date: z.string(), predicted_kg: quantity, actual_kg: quantity, absolute_error_kg: quantity, model_version: z.string() })),
}).passthrough();
function aiFailure(error: unknown) {
  const e = error instanceof WasteAiError ? error : undefined;
  return { status: e?.code === 'AI_TIMEOUT' ? 504 : e?.upstreamStatus === 404 ? 404 : e?.upstreamStatus === 409 ? 409 : 502,
    body: { success: false, error: { code: e?.code ?? 'AI_UNAVAILABLE', message: 'Saved forecast or AI service unavailable.' } } };
}
adminRouter.get('/waste/forecast/daily', requireAuth, requireRole('ADMIN'), async (_req, res) => {
  try {
    const { predictions, ...meta } = await readWasteForecast('/forecasts/daily', dailySchema);
    res.json({ success: true, data: predictions, meta });
  } catch (error) { const failure = aiFailure(error); res.status(failure.status).json(failure.body); }
});
adminRouter.get('/waste/forecast/monthly', requireAuth, requireRole('ADMIN'), async (_req, res) => {
  try {
    const { predictions, ...meta } = await readWasteForecast('/forecasts/monthly', monthlySchema);
    res.json({ success: true, data: predictions.map(p => ({ series: p.category, forecast_loads: p.predicted_loads,
      forecast_month: meta.forecast_month, selected_method: p.selected_method, actual_method: p.actual_method, unit: p.unit })), meta });
  } catch (error) { const failure = aiFailure(error); res.status(failure.status).json(failure.body); }
});
adminRouter.get('/waste/forecast/accuracy', requireAuth, requireRole('ADMIN'), async (_req, res) => {
  try { res.json({ success: true, data: await readWasteForecast('/forecasts/accuracy', accuracySchema) }); }
  catch (error) { const failure = aiFailure(error); res.status(failure.status).json(failure.body); }
});
adminRouter.get('/waste/history', requireAuth, requireRole('ADMIN'), async (_req, res, next) => {
  try {
    const records = await prisma.monthlyWasteLoad.findMany({ where: { status: 'confirmed' }, orderBy: { month: 'asc' } });
    res.json({ success: true, data: records.map(r => ({ month: r.month.toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' }),
      monthKey: r.month.toISOString().slice(0,7), degradable: r.degLoads, nonDegradable: r.nondegLoads })) });
  } catch (error) { next(error); }
});
const loadsSchema = z.object({ degradableLoads: quantity, nonDegradableLoads: quantity });
const createActualSchema = loadsSchema.extend({ month: monthSchema });
async function saveActual(monthKey: string, loads: z.infer<typeof loadsSchema>, edit: boolean, actor: string | undefined) {
  const month = new Date(`${monthKey}-01T00:00:00.000Z`);
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(hashtextextended('monthly-actuals', 0))`;
    const existing = await tx.monthlyWasteLoad.findUnique({ where: { month } });
    const legacy = await tx.wasteRecord.findMany({ where: { month: monthKey } });
    if (edit && !existing) return { error: 'NOT_FOUND' as const };
    if (!edit && (existing || legacy.length)) return { error: 'ALREADY_EXISTS' as const };
    if (edit && (legacy.length !== 1 || existing?.status !== 'confirmed')) return { error: 'RECORD_CONFLICT' as const };
    if (edit && existing) {
      await tx.$executeRaw`INSERT INTO public.monthly_waste_load_revisions (month, previous_deg_loads, previous_nondeg_loads, new_deg_loads, new_nondeg_loads, changed_by) VALUES (${month}::date, ${existing.degLoads}, ${existing.nondegLoads}, ${loads.degradableLoads}, ${loads.nonDegradableLoads}, ${actor ?? null})`;
    }
    const record = edit ? await tx.wasteRecord.update({ where: { id: legacy[0]!.id }, data: loads }) : await tx.wasteRecord.create({ data: { month: monthKey, ...loads } });
    const values = { degLoads: loads.degradableLoads, nondegLoads: loads.nonDegradableLoads, status: 'confirmed' };
    await tx.monthlyWasteLoad.upsert({ where: { month }, update: values, create: { month, ...values } });
    return { record };
  });
}
async function refreshStatus() {
  try { return { status: 'completed', ...await refreshMonthlyForecast() }; }
  catch (error) { return { status: 'unconfirmed', code: error instanceof WasteAiError ? error.code : 'AI_REFRESH_FAILED', message: 'Actual records saved. Forecast refresh could not be confirmed.' }; }
}
function currentMonth() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit' }).formatToParts(new Date()).filter(p => p.type === 'year' || p.type === 'month').reduce((a,p) => ({ ...a, [p.type]: p.value }), {} as Record<string,string>); }
adminRouter.post('/waste/actuals', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const { month, ...loads } = createActualSchema.parse(req.body);
    const now = currentMonth();
    if (month >= `${now.year}-${now.month}` || month < '1900-01') return res.status(400).json({ success: false, error: { code: 'INVALID_MONTH', message: 'Select a completed historical month.' } });
    const result = await saveActual(month, loads, false, req.user?.id);
    if ('error' in result) return res.status(409).json({ success: false, error: { code: result.error, message: 'Record already exists. Use Edit.' } });
    res.status(201).json({ success: true, data: result.record, forecastRefresh: await refreshStatus() });
  } catch (error) { next(error); }
});
adminRouter.patch('/waste/actuals/:month', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const month = monthSchema.parse(req.params.month);
    const loads = loadsSchema.parse(req.body);
    const result = await saveActual(month, loads, true, req.user?.id);
    if ('error' in result) return res.status(result.error === 'NOT_FOUND' ? 404 : 409).json({ success: false, error: { code: result.error, message: 'Record missing or inconsistent.' } });
    res.json({ success: true, data: result.record, forecastRefresh: await refreshStatus() });
  } catch (error) { next(error); }
});
adminRouter.post('/waste/forecast/monthly/refresh', requireAuth, requireRole('ADMIN'), async (_req, res) => {
  try { res.json({ success: true, data: await refreshMonthlyForecast() }); }
  catch (error) { const failure = aiFailure(error); res.status(failure.status).json(failure.body); }
});
