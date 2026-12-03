import { Text, View } from "react-native";

type LatLng = { latitude: number; longitude: number };

type Props = {
  path: LatLng[];
  driver: LatLng | null;
  pickups: LatLng[];
  trail: LatLng[];
  live: boolean;
  height?: number;
};

export function TripMap({ driver, pickups, height = 280 }: Props) {
  return (
    <View
      style={{
        height,
        width: "100%",
        backgroundColor: "#F1F5F9",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 16,
      }}
    >
      <Text style={{ fontSize: 40 }}>🧭</Text>
      <Text style={{ fontSize: 14, fontWeight: "700", marginTop: 8 }}>
        Mapbox Navigation
      </Text>
      <Text style={{ fontSize: 12, color: "#64748B", marginTop: 4 }}>
        Turn-by-turn navigation runs on the mobile app
      </Text>
      {driver && (
        <Text style={{ fontSize: 11, color: "#64748B", marginTop: 8 }}>
          Current: {driver.latitude.toFixed(5)}, {driver.longitude.toFixed(5)}
        </Text>
      )}
      <Text style={{ fontSize: 11, color: "#64748B" }}>
        Stops: {pickups.length}
      </Text>
    </View>
  );
}