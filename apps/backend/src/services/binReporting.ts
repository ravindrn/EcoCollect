import { z } from 'zod';

export const WASTE_TYPES = ['GENERAL', 'DEGRADABLE', 'NON_DEGRADABLE', 'RECYCLABLE'] as const;
export const ISSUE_TYPES = ['OVERFLOWING', 'DAMAGED', 'SCATTERED_WASTE', 'MISSED_COLLECTION', 'MISSING', 'OTHER'] as const;
export const REPORT_STATUSES = ['PENDING', 'IN_PROGRESS', 'RESOLVED', 'REJECTED'] as const;
export type ReportStatus = typeof REPORT_STATUSES[number];

export const createBinSchema = z.object({
  areaId: z.string().uuid(),
  placeId: z.string().uuid().optional(),
  landmark: z.string().trim().min(1).max(160),
  wasteType: z.enum(WASTE_TYPES),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
}).strict().refine(v => (v.latitude === undefined) === (v.longitude === undefined),
  'Provide both latitude and longitude or neither');

export const submitReportSchema = z.object({
  issueType: z.enum(ISSUE_TYPES),
  description: z.string().trim().max(1000).optional(),
}).strict().refine(v => v.issueType !== 'OTHER' || !!v.description,
  'Provide a description for Other');

export const updateStatusSchema = z.object({
  status: z.enum(REPORT_STATUSES),
  expectedStatus: z.enum(REPORT_STATUSES),
  remarks: z.string().trim().max(500).optional(),
}).strict().refine(v => (v.status !== 'REJECTED' && v.status !== 'PENDING') || !!v.remarks,
  'Enter a reason to reject or reopen a report');

export function areaCodePrefix(areaName: string) {
  return areaName.normalize('NFKD').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'BIN';
}

export function nextBinCode(prefix: string, codes: readonly string[]) {
  let largest = 0;
  for (const code of codes) {
    if (!code.startsWith(prefix + '-')) continue;
    const suffix = code.slice(prefix.length + 1);
    if (/^\d{1,10}$/.test(suffix)) largest = Math.max(largest, Number(suffix));
  }
  return prefix + '-' + String(largest + 1).padStart(3, '0');
}

export function canTransition(from: ReportStatus, to: ReportStatus) {
  const allowed: Record<ReportStatus, readonly ReportStatus[]> = {
    PENDING: ['IN_PROGRESS', 'RESOLVED', 'REJECTED'],
    IN_PROGRESS: ['RESOLVED', 'REJECTED'],
    RESOLVED: ['PENDING'],
    REJECTED: ['PENDING'],
  };
  return allowed[from].includes(to);
}

export function reportUrl(base: string, publicId: string) {
  return new URL('/report/bin/' + encodeURIComponent(publicId), base).toString();
}

// In-memory pilot rate limiter with bounded storage. Use a shared, persistent
// limiter at the trusted proxy for multi-instance public production deployment.
export function createReportLimiter(windowMs = 10 * 60 * 1000, max = 8, capacity = 10000) {
  const entries = new Map<string, { count: number; expires: number }>();
  return (key: string, now = Date.now()) => {
    for (const [k, v] of entries) {
      if (v.expires <= now) entries.delete(k);
      else break; // Fixed TTL and insertion order.
    }
    const entry = entries.get(key);
    if (entry) {
      if (entry.count >= max) return Math.max(1, Math.ceil((entry.expires - now) / 1000));
      entry.count++;
      return 0;
    }
    if (entries.size >= capacity) return Math.ceil(windowMs / 1000);
    entries.set(key, { count: 1, expires: now + windowMs });
    return 0;
  };
}
