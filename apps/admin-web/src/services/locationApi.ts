import { api } from './http';

export type ManagedPlace = {
  id: string;
  name: string;
  areaId: string;
  _count: { wasteBins: number; routeStops: number; citizenProfiles: number };
};

export type PlacePage = { items: ManagedPlace[]; total: number; page: number; pageSize: number };

export const locationApi = {
  list: (areaId: string, page: number) => api.get<PlacePage>(
    '/admin/places?' + new URLSearchParams({ areaId, page: String(page) }).toString(), { auth: true },
  ),
  create: (areaId: string, name: string) => api.post<ManagedPlace>('/admin/places', { areaId, name }, { auth: true }),
  rename: (id: string, name: string) => api.patch<ManagedPlace>('/admin/places/' + encodeURIComponent(id), { name }, { auth: true }),
};
