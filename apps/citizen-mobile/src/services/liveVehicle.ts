import { api } from "./http";

export type LiveVehicleLocation = {
  latitude: number;
  longitude: number;
  speed: number | null;
  heading: number | null;
  recordedAt: string;
};

export type LiveVehicleVehicle = {
  id: string;
  plateNumber: string;
  name: string | null;
};

export type LiveVehicleArea = {
  id: string;
  name: string;
};

export type LiveVehicleSchedule = {
  startTime: string;
  dayName: string;
};

export type LiveVehicleRouteStop = {
  id: string;
  order: number;
  place: {
    id: string;
    name: string;
    latitude: number;
    longitude: number;
    locationStatus: string;
  };
};

export type LiveVehicleRoute = {
  startTime: string;
  stops: LiveVehicleRouteStop[];
};

export type LiveVehicleResponse = {
  area: LiveVehicleArea;
  scheduledToday: boolean;
  schedule: LiveVehicleSchedule | null;
  route: LiveVehicleRoute | null;
  vehicle: LiveVehicleVehicle | null;
  location: LiveVehicleLocation | null;
  isLive: boolean;
  fetchedAt: string;
};

/**
 * Fetch the live vehicle for an area.
 * Requires auth. Citizens can only access their own area.
 */
export async function getLiveVehicle(
  areaId: string,
): Promise<LiveVehicleResponse> {
  return api.get<LiveVehicleResponse>(`/areas/${areaId}/live-vehicle`, {
    auth: true,
  });
}
