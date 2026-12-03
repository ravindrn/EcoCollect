import { useEffect, useRef } from "react";
import { View } from "react-native";
import Mapbox, {
  Camera,
  MapView,
  ShapeSource,
  LineLayer,
  PointAnnotation,
} from "@rnmapbox/maps";
import Navigation, {
  NAVIGATION_MAP_VIEW_IMPL,
  NavigationViewport,
} from "@rnmapbox/navigation";
import "@/config/mapbox"; // ensures tokens are set

type LatLng = { latitude: number; longitude: number };

type Props = {
  path: LatLng[];
  driver: LatLng | null;
  pickups: LatLng[];
  trail: LatLng[];
  live: boolean;
  height?: number;
};

// Convert app coords to Mapbox [lng, lat]
const toLngLat = (p: LatLng): [number, number] => [p.longitude, p.latitude];

export function TripMap({ path, driver, pickups, trail, live, height = 280 }: Props) {
  const navStarted = useRef(false);
  const cameraRef = useRef<Camera>(null);

  const origin = driver ?? path[0] ?? { latitude: 6.0534, longitude: 80.2251 };
  const destination = pickups[0] ?? path[path.length - 1] ?? origin;

  // Start navigation once when the trip is active
  useEffect(() => {
    if (!live || navStarted.current) return;
    if (!driver || pickups.length === 0) return;

    navStarted.current = true;
    const routeOrigin = toLngLat(driver);
    const routeDest = toLngLat(destination);

    Navigation.requestRoutes({
      waypoints: [routeOrigin, routeDest],
      profile: "driving-traffic",
    })
      .then(({ main }) => {
        Navigation.startActiveGuidance(main, { simulate: true });
      })
      .catch((err) => {
        console.warn("[TripMap] route request failed", err);
      });

    return () => {
      // The API for stopping guidance is not exposed directly.
      // Guidance stops when the component unmounts or a new route starts.
      navStarted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, driver?.latitude, driver?.longitude, destination.latitude, destination.longitude]);

  const routeCoords = path.map(toLngLat);
  const trailCoords = trail.map(toLngLat);
  const geojsonRoute = {
    type: "Feature",
    geometry: { type: "LineString", coordinates: routeCoords },
    properties: {},
  };
  const geojsonTrail = {
    type: "Feature",
    geometry: { type: "LineString", coordinates: trailCoords },
    properties: {},
  };

  return (
    <MapView style={{ height, width: "100%" }} mapViewImpl={NAVIGATION_MAP_VIEW_IMPL}>
      <Camera
        ref={cameraRef}
        defaultSettings={{
          centerCoordinate: toLngLat(origin),
          zoomLevel: 14,
        }}
      />

      <NavigationViewport padding={{ top: 16, bottom: 120, left: 16, right: 16 }} />

      {/* Planned route */}
      {routeCoords.length > 1 && (
        <ShapeSource id="route" shape={geojsonRoute as any}>
          <LineLayer
            id="routeLine"
            style={{
              lineColor: "#059669",
              lineWidth: 4,
              lineCap: "round",
              lineJoin: "round",
            }}
          />
        </ShapeSource>
      )}

      {/* Breadcrumb trail */}
      {trailCoords.length > 1 && (
        <ShapeSource id="trail" shape={geojsonTrail as any}>
          <LineLayer
            id="trailLine"
            style={{ lineColor: "#F59E0B", lineWidth: 3 }}
          />
        </ShapeSource>
      )}

      {/* Pickup pins */}
      {pickups.map((p, i) => (
        <PointAnnotation
          key={`pickup-${i}`}
          id={`pickup-${i}`}
          coordinate={toLngLat(p)}
        >
          <View
            style={{
              width: 16,
              height: 16,
              borderRadius: 8,
              backgroundColor: "#2563EB",
              borderWidth: 2,
              borderColor: "#FFFFFF",
            }}
          />
        </PointAnnotation>
      ))}

      {/* Driver location puck */}
      {driver && (
        <PointAnnotation id="driver" coordinate={toLngLat(driver)}>
          <View
            style={{
              width: 20,
              height: 20,
              borderRadius: 10,
              backgroundColor: live ? "#10B981" : "#94A3B8",
              borderWidth: 3,
              borderColor: "#FFFFFF",
            }}
          />
        </PointAnnotation>
      )}
    </MapView>
  );
}