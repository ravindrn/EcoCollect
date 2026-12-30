import { api, ApiError } from './http';
import { env } from '../config/env';
import { adminSession } from './session';

export const issueLabels = {
  OVERFLOWING: 'Overflowing bin', DAMAGED: 'Damaged bin', SCATTERED_WASTE: 'Waste around bin',
  MISSED_COLLECTION: 'Missed collection', MISSING: 'Missing bin', OTHER: 'Other',
} as const;
export const wasteLabels = {
  GENERAL: 'General waste', DEGRADABLE: 'Degradable', NON_DEGRADABLE: 'Non-degradable', RECYCLABLE: 'Recyclable',
} as const;
export const statusLabels = {
  PENDING: 'Pending', IN_PROGRESS: 'In progress', RESOLVED: 'Resolved', REJECTED: 'Rejected',
} as const;
export type Issue = keyof typeof issueLabels;
export type WasteType = keyof typeof wasteLabels;
export type Status = keyof typeof statusLabels;
export type PublicBin = {
  code: string; landmark: string; wasteType: WasteType; area: { name: string }; place: { name: string } | null;
};
export type Bin = PublicBin & {
  id: string; isActive: boolean; latitude: number | null; longitude: number | null;
  area: { id: string; name: string; isActive: boolean };
  place: { id: string; name: string } | null;
  _count?: { reports: number };
};
export type Report = {
  id: string; issueType: Issue; description: string | null; status: Status; bin: Bin;
  createdAt: string; updatedAt: string; resolvedAt: string | null;
  _count?: { photos: number };
};
export type History = { id: string; previousStatus: Status | null; newStatus: Status; remarks: string | null; changedAt: string };
export type EvidencePhoto = { id: string; position: number; width: number; height: number; byteSize: number; createdAt: string };
export type ReportDetail = Report & { history: History[]; photos: EvidencePhoto[] };
export type Page<T> = { items: T[]; total: number; page: number; pageSize: number };
export type Overview = { totalBins: number; activeBins: number; statusCounts: Record<Status, number> };
export type QRLabel = { code: string; area: string; place: string | null; landmark: string; url: string; qrImage: string };
export type Place = { id: string; name: string };
export type RegisterBin = { areaId: string; placeId?: string; landmark: string; wasteType: WasteType; latitude?: number; longitude?: number };
const admin = { auth: true };
function qs(values: Record<string, string | number | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== undefined && value !== '') query.set(key, String(value));
  return query.size ? '?' + query.toString() : '';
}
export const binApi = {
  overview: (areaId: string) => api.get<Overview>('/admin/bins/overview' + qs({ areaId }), admin),
  bins: (areaId: string, page: number) => api.get<Page<Bin>>('/admin/bins' + qs({ areaId, page }), admin),
  reports: (areaId: string, page: number, status: string, issueType: string, binId: string) =>
    api.get<Page<Report>>('/admin/bins/reports' + qs({ areaId, page, status, issueType, binId }), admin),
  register: (body: RegisterBin) => api.post<Bin>('/admin/bins', body, admin),
  setActive: (id: string, isActive: boolean) => api.patch<Bin>('/admin/bins/' + id, { isActive }, admin),
  qr: (id: string) => api.get<QRLabel>('/admin/bins/' + id + '/qr', admin),
  detail: (id: string) => api.get<ReportDetail>('/admin/bins/reports/' + id, admin),
  setStatus: (id: string, expectedStatus: Status, status: Status, remarks: string) =>
    api.patch<ReportDetail>('/admin/bins/reports/' + id + '/status', { expectedStatus, status, remarks }, admin),
  places: (areaId: string, q = '') => api.get<Place[]>('/places' + qs({ areaId, q, limit: 200 })),
  publicBin: (publicId: string) => api.get<PublicBin>('/public/bins/' + encodeURIComponent(publicId)),
  submit: (publicId: string, issueType: Issue, description: string, photos: File[] = []) => {
    const path = '/public/bins/' + encodeURIComponent(publicId) + '/reports';
    if (!photos.length) return api.post<{ id: string; status: Status }>(path, { issueType, description });
    const form = new FormData();
    form.set('issueType', issueType);
    form.set('description', description);
    photos.forEach(file => form.append('photos', file));
    return api.post<{ id: string; status: Status }>(path, form);
  },
  photo: async (reportId: string, photoId: string, signal?: AbortSignal) => {
    const token = adminSession.getToken();
    if (!token) throw new ApiError('Admin session expired.', 401);
    const url = env.apiBaseUrl + '/admin/bins/reports/' + encodeURIComponent(reportId) + '/photos/' + encodeURIComponent(photoId);
    const response = await fetch(url, { headers: { Accept: 'image/png', Authorization: 'Bearer ' + token }, signal, cache: 'no-store' });
    if (!response.ok) throw new ApiError('Unable to load evidence photo.', response.status);
    if (response.headers.get('Content-Type')?.split(';')[0] !== 'image/png') throw new ApiError('Unexpected evidence image format.', 502);
    return response.blob();
  },
};
