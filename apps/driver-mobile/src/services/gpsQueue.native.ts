import "expo-sqlite/localStorage/install";
import * as Location from "expo-location";

import { flushRouteAlerts } from "./routeAlert";
import { getMyVehicle, pingVehicle } from "./vehicle";

const STORAGE_KEY = "ecocollect.driver.gpsQueue";

export type QueuedGpsPoint = {
  id: string;
  latitude: number;
  longitude: number;
  speedKmh: number | null;
  recordedAt: string;
};

export class GpsDeniedError extends Error {
  constructor() {
    super("DENIED");
    this.name = "GpsDeniedError";
  }
}

type Fix = {
  latitude: number;
  longitude: number;
  speedKmh: number | null;
};

function readQueue(): QueuedGpsPoint[] {
  if (typeof localStorage === "undefined") return [];
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as QueuedGpsPoint[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeQueue(points: QueuedGpsPoint[]): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(points));
}

export function queuedPointCount(): number {
  return readQueue().length;
}

export function clearGpsQueue(): void {
  writeQueue([]);
}

export function latestQueuedPoint(): {
  latitude: number;
  longitude: number;
} | null {
  const points = readQueue();
  const last = points[points.length - 1];
  return last ? { latitude: last.latitude, longitude: last.longitude } : null;
}

export function enqueueFix(fix: Fix): number {
  const points = readQueue();
  points.push({
    id: `gps-${Date.now()}`,
    latitude: fix.latitude,
    longitude: fix.longitude,
    speedKmh: fix.speedKmh,
    recordedAt: new Date().toISOString(),
  });
  writeQueue(points);
  return points.length;
}

export async function flushQueue(online: boolean): Promise<number> {
  const points = readQueue();
  if (!online || points.length === 0) return points.length;

  let vehicle: Awaited<ReturnType<typeof getMyVehicle>>;

  try {
    vehicle = await getMyVehicle();
  } catch (error) {
    console.warn("[GPS DEBUG] Vehicle lookup failed:", error);
    return points.length;
  }

  if (!vehicle) {
    console.warn(
      "[GPS DEBUG] No assigned vehicle. Queued points:",
      points.length,
    );
    return points.length;
  }

  console.log(
    "[GPS DEBUG] Uploading points:",
    points.length,
    "Vehicle:",
    vehicle.plateNumber,
  );

  const remaining: QueuedGpsPoint[] = [];
  let uploaded = 0;

  for (const point of points) {
    try {
      await pingVehicle(vehicle.id, point);
      uploaded++;
    } catch (error) {
      console.warn("[GPS DEBUG] Ping failed:", error);
      remaining.push(point);
    }
  }

  console.log("[GPS DEBUG] Upload result:", {
    uploaded,
    remaining: remaining.length,
  });
  writeQueue(remaining);
  await flushRouteAlerts(true);
  return remaining.length;
}

async function ensureLocationPermission(): Promise<void> {
  const current = await Location.getForegroundPermissionsAsync();
  const permission = current.granted
    ? current
    : await Location.requestForegroundPermissionsAsync();

  if (!permission.granted) {
    throw new GpsDeniedError();
  }
}

function toFix(location: Location.LocationObject): Fix {
  console.log("[GPS DEBUG] Raw location:", {
    latitude: location.coords.latitude,
    longitude: location.coords.longitude,
    accuracy: location.coords.accuracy,
    timestamp: new Date(location.timestamp).toISOString(),
  });

  const speed = location.coords.speed;

  return {
    latitude: location.coords.latitude,
    longitude: location.coords.longitude,
    speedKmh: typeof speed === "number" ? Math.round(speed * 3.6) : null,
  };
}

export function watchFixes(
  onFix: (fix: Fix) => void,
  onError: (error: unknown) => void,
): () => void {
  let cancelled = false;
  let subscription: Location.LocationSubscription | null = null;

  void ensureLocationPermission()
    .then(() =>
      Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: 4000,
          distanceInterval: 0,
        },
        (location) => {
          onFix(toFix(location));
        },
        (message) => {
          onError(new Error(message));
        },
      ),
    )
    .then((result) => {
      if (cancelled) {
        result.remove();
      } else {
        subscription = result;
      }
    })
    .catch(onError);

  return () => {
    cancelled = true;
    subscription?.remove();
  };
}

export async function readCurrentFix(): Promise<Fix> {
  await ensureLocationPermission();

  const location = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });

  return toFix(location);
}
