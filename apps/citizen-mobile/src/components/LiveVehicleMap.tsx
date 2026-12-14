
import { View, Text } from "react-native";
import Mapbox from "@rnmapbox/maps";
import type { RouteGeometry } from "../services/directions";

type MapLocation = {
  latitude: number;
  longitude: number;
};

type Props = {
  citizenLocation: MapLocation | null;
  vehicleLocation: MapLocation | null;
  isLive: boolean;
  plateNumber?: string;
  speed?: number | null;
  routeGeometry: RouteGeometry | null;
};

const mapboxToken = process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN;

if (mapboxToken) {
  Mapbox.setAccessToken(mapboxToken);
}

export function LiveVehicleMap({
  citizenLocation,
  vehicleLocation,
  isLive,
  plateNumber,
  speed,
  routeGeometry,
}: Props) {
  const firstRoutePoint = routeGeometry?.coordinates[0];
  const lastRoutePoint =
    routeGeometry?.coordinates[routeGeometry.coordinates.length - 1];

  const center =
    citizenLocation ??
    vehicleLocation ??
    (firstRoutePoint
      ? {
          longitude: firstRoutePoint[0],
          latitude: firstRoutePoint[1],
        }
      : null);

  if (!center) return null;

  return (
    <Mapbox.MapView
      style={{ flex: 1 }}
      styleURL={Mapbox.StyleURL.Street}
      compassEnabled={false}
      scaleBarEnabled={false}
    >
      <Mapbox.Camera
        zoomLevel={12}
        centerCoordinate={[center.longitude, center.latitude]}
        animationMode="flyTo"
        animationDuration={500}
      />

      {routeGeometry && (
        <Mapbox.ShapeSource
          id="collection-route-source"
          shape={routeGeometry}
        >
          <Mapbox.LineLayer
            id="collection-route-line"
            style={{
              lineColor: "#0D9488",
              lineWidth: 5,
              lineOpacity: 0.9,
              lineCap: "round",
              lineJoin: "round",
            }}
          />
        </Mapbox.ShapeSource>
      )}

      {/* START MARKER */}
      {firstRoutePoint && (
        <Mapbox.PointAnnotation
          id="collection-route-start"
          coordinate={firstRoutePoint}
          title="Start Point"
        >
          <View
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: "#16A34A",
              borderWidth: 3,
              borderColor: "#FFFFFF",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: "#FFFFFF", fontSize: 13, fontWeight: "bold" }}>
              S
            </Text>
          </View>
        </Mapbox.PointAnnotation>
      )}

      {/* END MARKER */}
      {lastRoutePoint && (
        <Mapbox.PointAnnotation
          id="collection-route-end"
          coordinate={lastRoutePoint}
          title="End Point"
        >
          <View
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: "#DC2626",
              borderWidth: 3,
              borderColor: "#FFFFFF",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: "#FFFFFF", fontSize: 13, fontWeight: "bold" }}>
              E
            </Text>
          </View>
        </Mapbox.PointAnnotation>
      )}

      {citizenLocation && (
        <Mapbox.PointAnnotation
          id="citizen-location"
          coordinate={[
            citizenLocation.longitude,
            citizenLocation.latitude,
          ]}
          title="Your location"
        >
          <View
            style={{
              width: 20,
              height: 20,
              borderRadius: 10,
              backgroundColor: "#2563EB",
              borderWidth: 3,
              borderColor: "#FFFFFF",
            }}
          />
        </Mapbox.PointAnnotation>
      )}

      {vehicleLocation && (
        <Mapbox.PointAnnotation
          id="collection-truck"
          coordinate={[
            vehicleLocation.longitude,
            vehicleLocation.latitude,
          ]}
          title={plateNumber ?? "Collection Truck"}
          snippet={
            isLive
              ? `Live · ${speed ?? 0} km/h`
              : "Last recorded location"
          }
        >
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: isLive ? "#16A34A" : "#6B7280",
              borderWidth: 3,
              borderColor: "#FFFFFF",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "bold" }}>
              TR
            </Text>
          </View>
        </Mapbox.PointAnnotation>
      )}
    </Mapbox.MapView>
  );
}
