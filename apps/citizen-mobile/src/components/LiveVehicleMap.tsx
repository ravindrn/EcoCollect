import { View, Text } from "react-native";
import Mapbox from "@rnmapbox/maps";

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
}: Props) {
  const center = citizenLocation ?? vehicleLocation;

  if (!center) return null;

  return (
    <Mapbox.MapView
      style={{ flex: 1 }}
      styleURL={Mapbox.StyleURL.Street}
      compassEnabled={false}
      scaleBarEnabled={false}
    >
      <Mapbox.Camera
        zoomLevel={14}
        centerCoordinate={[center.longitude, center.latitude]}
        animationMode="flyTo"
        animationDuration={500}
      />

      {citizenLocation && (
        <Mapbox.PointAnnotation
          id="citizen-location"
          coordinate={[citizenLocation.longitude, citizenLocation.latitude]}
        >
          <Mapbox.MarkerView
            coordinate={[citizenLocation.longitude, citizenLocation.latitude]}
          >
            <Mapbox.UserLocation visible androidRenderMode="normal" />
          </Mapbox.MarkerView>
        </Mapbox.PointAnnotation>
      )}

      {vehicleLocation && (
        <Mapbox.PointAnnotation
          id="collection-truck"
          coordinate={[vehicleLocation.longitude, vehicleLocation.latitude]}
          title={plateNumber ?? "Collection Truck"}
          snippet={
            isLive ? `Live · ${speed ?? 0} km/h` : "Last recorded location"
          }
        >
          <Mapbox.MarkerView
            coordinate={[vehicleLocation.longitude, vehicleLocation.latitude]}
          >
            <View
              style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: isLive ? "#16A34A" : "#6B7280",
                borderWidth: 3,
                borderColor: "#FFFFFF",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ color: "#FFFFFF", fontSize: 17 }}>🚛</Text>
            </View>
          </Mapbox.MarkerView>
        </Mapbox.PointAnnotation>
      )}
    </Mapbox.MapView>
  );
}
