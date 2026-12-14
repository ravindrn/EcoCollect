export type RoutePoint = {
  latitude: number;
  longitude: number;
};

export type RouteGeometry = {
  type: "LineString";
  coordinates: [number, number][];
};

type DirectionsResponse = {
  routes?: {
    geometry?: RouteGeometry;
  }[];
  message?: string;
};

export async function getDrivingRoute(
  points: RoutePoint[],
  signal?: AbortSignal,
): Promise<RouteGeometry | null> {
  const token = process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN;

  if (!token) {
    throw new Error("Mapbox access token is missing.");
  }

  const validPoints = points.filter(
    (point) =>
      Number.isFinite(point.latitude) &&
      Number.isFinite(point.longitude) &&
      point.latitude >= -90 &&
      point.latitude <= 90 &&
      point.longitude >= -180 &&
      point.longitude <= 180,
  );

  if (validPoints.length < 2) return null;

  if (validPoints.length > 25) {
    throw new Error("Mapbox Directions supports up to 25 route coordinates.");
  }

  const coordinates = validPoints
    .map((point) => `${point.longitude},${point.latitude}`)
    .join(";");

  const url =
    `https://api.mapbox.com/directions/v5/mapbox/driving/${coordinates}` +
    `?geometries=geojson&overview=full&steps=false` +
    `&access_token=${encodeURIComponent(token)}`;

  const response = await fetch(url, { signal });

  if (!response.ok) {
    throw new Error(`Directions API failed: HTTP ${response.status}`);
  }

  const result = (await response.json()) as DirectionsResponse;
  const geometry = result.routes?.[0]?.geometry;

  if (
    !geometry ||
    geometry.type !== "LineString" ||
    geometry.coordinates.length < 2
  ) {
    return null;
  }

  return geometry;
}
