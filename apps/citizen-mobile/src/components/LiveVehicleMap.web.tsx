
import { useEffect, useRef } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";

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

export function LiveVehicleMap({
  citizenLocation,
  vehicleLocation,
  isLive,
  plateNumber,
  speed,
}: Props) {
  const mapContainer = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const citizenMarker = useRef<mapboxgl.Marker | null>(null);
  const vehicleMarker = useRef<mapboxgl.Marker | null>(null);

  const center = citizenLocation ?? vehicleLocation;

  useEffect(() => {
    if (!mapContainer.current || !mapboxToken || !center) return;

    mapboxgl.accessToken = mapboxToken;

    const map = new mapboxgl.Map({
      container: mapContainer.current,
      style: "mapbox://styles/mapbox/streets-v12",
      center: [center.longitude, center.latitude],
      zoom: 15,
    });

    map.addControl(new mapboxgl.NavigationControl(), "top-right");

    mapRef.current = map;

    return () => {
      citizenMarker.current?.remove();
      vehicleMarker.current?.remove();
      citizenMarker.current = null;
      vehicleMarker.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;

    if (!map) return;

    if (citizenLocation) {
      const element = document.createElement("div");
      element.style.cssText =
        "width:18px;height:18px;background:#2563EB;border:3px solid white;border-radius:50%;box-shadow:0 1px 5px #0006;";

      if (!citizenMarker.current) {
        citizenMarker.current = new mapboxgl.Marker({ element })
          .setLngLat([
            citizenLocation.longitude,
            citizenLocation.latitude,
          ])
          .setPopup(new mapboxgl.Popup().setText("Your location"))
          .addTo(map);
      } else {
        citizenMarker.current.setLngLat([
          citizenLocation.longitude,
          citizenLocation.latitude,
        ]);
      }
    } else {
      citizenMarker.current?.remove();
      citizenMarker.current = null;
    }

    if (vehicleLocation) {
      const element = document.createElement("div");
      element.style.cssText = `
        width:34px;height:34px;background:${isLive ? "#16A34A" : "#6B7280"};
        border:3px solid white;border-radius:50%;display:flex;
        align-items:center;justify-content:center;font-size:18px;
        box-shadow:0 1px 5px #0006;
      `;
      element.textContent = "🚛";

      if (!vehicleMarker.current) {
        vehicleMarker.current = new mapboxgl.Marker({ element })
          .setLngLat([
            vehicleLocation.longitude,
            vehicleLocation.latitude,
          ])
          .setPopup(
            new mapboxgl.Popup().setText(
              `${plateNumber ?? "Collection Truck"} · ${
                isLive ? `Live · ${speed ?? 0} km/h` : "Last recorded location"
              }`
            )
          )
          .addTo(map);
      } else {
        vehicleMarker.current.setLngLat([
          vehicleLocation.longitude,
          vehicleLocation.latitude,
        ]);
      }
    } else {
      vehicleMarker.current?.remove();
      vehicleMarker.current = null;
    }
  }, [citizenLocation, vehicleLocation, isLive, plateNumber, speed]);

  if (!mapboxToken) {
    return <div>Mapbox access token is missing.</div>;
  }

  return (
    <div
      ref={mapContainer}
      style={{ width: "100%", height: "100%", minHeight: 300 }}
    />
  );
}
