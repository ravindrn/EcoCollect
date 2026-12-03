import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";

type Props = {
  latitude: number;
  longitude: number;
  isLive: boolean;
  plateNumber?: string;
  speed?: number | null;
};

export function LiveVehicleMap({
  latitude,
  longitude,
  isLive,
  plateNumber,
  speed,
}: Props) {
  return (
    <MapView
      provider={PROVIDER_GOOGLE}
      style={{ flex: 1 }}
      initialRegion={{
        latitude,
        longitude,
        latitudeDelta: 0.02,
        longitudeDelta: 0.02,
      }}
      showsUserLocation
      showsCompass={false}
      showsScale={false}
    >
      <Marker
        coordinate={{ latitude, longitude }}
        title={plateNumber ?? "Truck"}
        description={isLive ? `Live · ${speed ?? 0} km/h` : "Last seen"}
        pinColor={isLive ? "green" : "gray"}
      />
    </MapView>
  );
}