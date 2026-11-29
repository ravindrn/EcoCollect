import { APIProvider, Map, Marker } from "@vis.gl/react-google-maps";

type Props = {
  latitude: number;
  longitude: number;
  isLive: boolean;
  plateNumber?: string;
  speed?: number | null;
};

const WEB_API_KEY = "AIzaSyAkBfv7-PeBua1jZLx08e2xaTgnmT6zUSk";

export function LiveVehicleMap({
  latitude,
  longitude,
  isLive,
  plateNumber,
  speed,
}: Props) {
  return (
    <APIProvider apiKey={WEB_API_KEY}>
      <Map
        style={{ width: "100%", height: "100%" }}
        defaultCenter={{ lat: latitude, lng: longitude }}
        defaultZoom={15}
        gestureHandling="greedy"
        disableDefaultUI={false}
      >
        <Marker
          position={{ lat: latitude, lng: longitude }}
          title={plateNumber ?? "Truck"}
          label={isLive ? "Live" : "Offline"}
        />
      </Map>
    </APIProvider>
  );
}