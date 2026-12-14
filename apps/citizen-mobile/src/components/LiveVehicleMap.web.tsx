
import { useEffect, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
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

const TRAVELED_SOURCE = "route-traveled-source";
const REMAINING_SOURCE = "route-remaining-source";

function splitRouteAtTruck(
  route: RouteGeometry,
  truck: MapLocation | null,
) {
  const coordinates = route.coordinates;

  const empty: [number, number][] = [];

  if (coordinates.length < 2) {
    return { traveled: empty, remaining: coordinates };
  }

  if (!truck) {
    return { traveled: empty, remaining: coordinates };
  }

  const truckLng = truck.longitude;
  const truckLat = truck.latitude;
  const cosLat = Math.cos((truckLat * Math.PI) / 180);

  let nearestDistance = Infinity;
  let nearestIndex = 0;
  let nearestPoint: [number, number] = coordinates[0];

  for (let i = 0; i < coordinates.length - 1; i++) {
    const a = coordinates[i];
    const b = coordinates[i + 1];

    const ax = (a[0] - truckLng) * cosLat;
    const ay = a[1] - truckLat;
    const bx = (b[0] - truckLng) * cosLat;
    const by = b[1] - truckLat;

    const dx = bx - ax;
    const dy = by - ay;

    const lengthSquared = dx * dx + dy * dy;

    const t =
      lengthSquared === 0
        ? 0
        : Math.max(
            0,
            Math.min(1, -(ax * dx + ay * dy) / lengthSquared),
          );

    const projected: [number, number] = [
      a[0] + t * (b[0] - a[0]),
      a[1] + t * (b[1] - a[1]),
    ];

    const px = (projected[0] - truckLng) * cosLat;
    const py = projected[1] - truckLat;
    const distance = px * px + py * py;

    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestIndex = i;
      nearestPoint = projected;
    }
  }

  const traveled = [
    ...coordinates.slice(0, nearestIndex + 1),
    nearestPoint,
  ];

  const remaining = [
    nearestPoint,
    ...coordinates.slice(nearestIndex + 1),
  ];

  return { traveled, remaining };
}

function lineFeature(coordinates: [number, number][]) {
  return {
    type: "Feature" as const,
    properties: {},
    geometry: {
      type: "LineString" as const,
      coordinates,
    },
  };
}

export function LiveVehicleMap({
  citizenLocation,
  vehicleLocation,
  isLive,
  plateNumber,
  speed,
  routeGeometry,
}: Props) {
  const mapContainer = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);

  const citizenMarker = useRef<mapboxgl.Marker | null>(null);
  const vehicleMarker = useRef<mapboxgl.Marker | null>(null);
  const startMarker = useRef<mapboxgl.Marker | null>(null);
  const endMarker = useRef<mapboxgl.Marker | null>(null);

  const hasFittedRoute = useRef(false);

  const [mapReady, setMapReady] = useState(false);

  const firstRoutePoint = routeGeometry?.coordinates[0];

  const center =
    citizenLocation ??
    vehicleLocation ??
    (firstRoutePoint
      ? {
          longitude: firstRoutePoint[0],
          latitude: firstRoutePoint[1],
        }
      : null);

  // Initialize Mapbox.
  useEffect(() => {
    if (!mapContainer.current || !mapboxToken || !center || mapRef.current) {
      return;
    }

    mapboxgl.accessToken = mapboxToken;

    const map = new mapboxgl.Map({
      container: mapContainer.current,
      style: "mapbox://styles/mapbox/streets-v12",
      center: [center.longitude, center.latitude],
      zoom: 13,
    });

    mapRef.current = map;

    map.addControl(new mapboxgl.NavigationControl(), "top-right");

    map.on("load", () => {
      map.addSource(TRAVELED_SOURCE, {
        type: "geojson",
        data: lineFeature([]),
      });

      map.addSource(REMAINING_SOURCE, {
        type: "geojson",
        data: lineFeature([]),
      });

      map.addLayer({
        id: "route-traveled-line",
        type: "line",
        source: TRAVELED_SOURCE,
        layout: {
          "line-join": "round",
          "line-cap": "round",
        },
        paint: {
          "line-color": "#9CA3AF",
          "line-width": 5,
          "line-opacity": 0.9,
        },
      });

      map.addLayer({
        id: "route-remaining-line",
        type: "line",
        source: REMAINING_SOURCE,
        layout: {
          "line-join": "round",
          "line-cap": "round",
        },
        paint: {
          "line-color": "#2563EB",
          "line-width": 6,
          "line-opacity": 0.95,
        },
      });

      setMapReady(true);
    });
  }, [Boolean(center)]);

  // Remove map on unmount.
  useEffect(() => {
    return () => {
      citizenMarker.current?.remove();
      vehicleMarker.current?.remove();
      startMarker.current?.remove();
      endMarker.current?.remove();

      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  // Draw route progress and fit the full route once.
  useEffect(() => {
    const map = mapRef.current;

    if (!map || !mapReady || !routeGeometry) return;

    const updateRoute = () => {
      const progress = splitRouteAtTruck(
        routeGeometry,
        isLive ? vehicleLocation : null,
      );

      const traveledSource = map.getSource(
        TRAVELED_SOURCE,
      ) as mapboxgl.GeoJSONSource | undefined;

      const remainingSource = map.getSource(
        REMAINING_SOURCE,
      ) as mapboxgl.GeoJSONSource | undefined;

      traveledSource?.setData(lineFeature(progress.traveled));
      remainingSource?.setData(lineFeature(progress.remaining));

      const first = routeGeometry.coordinates[0];
      const last =
        routeGeometry.coordinates[routeGeometry.coordinates.length - 1];

      if (!startMarker.current) {
        const element = document.createElement("div");
        element.textContent = "S";
        element.style.cssText =
          "width:28px;height:28px;background:#16A34A;color:white;border:2px solid white;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:bold;box-shadow:0 1px 5px #0006;";

        startMarker.current = new mapboxgl.Marker({ element })
          .setLngLat(first)
          .setPopup(new mapboxgl.Popup().setText("Route Start"))
          .addTo(map);
      } else {
        startMarker.current.setLngLat(first);
      }

      if (!endMarker.current) {
        const element = document.createElement("div");
        element.textContent = "E";
        element.style.cssText =
          "width:28px;height:28px;background:#DC2626;color:white;border:2px solid white;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:bold;box-shadow:0 1px 5px #0006;";

        endMarker.current = new mapboxgl.Marker({ element })
          .setLngLat(last)
          .setPopup(new mapboxgl.Popup().setText("Route End"))
          .addTo(map);
      } else {
        endMarker.current.setLngLat(last);
      }

      if (!hasFittedRoute.current) {
        const bounds = new mapboxgl.LngLatBounds();

        routeGeometry.coordinates.forEach((point) => {
          bounds.extend(point);
        });

        if (citizenLocation) {
          bounds.extend([
            citizenLocation.longitude,
            citizenLocation.latitude,
          ]);
        }

        if (vehicleLocation) {
          bounds.extend([
            vehicleLocation.longitude,
            vehicleLocation.latitude,
          ]);
        }

        map.fitBounds(bounds, {
          padding: 65,
          maxZoom: 15,
          duration: 800,
        });

        hasFittedRoute.current = true;
      }
    };

    if (map.isStyleLoaded() && map.getSource(REMAINING_SOURCE)) {
      updateRoute();
    } else {
      map.once("load", updateRoute);
    }

    return () => {
      map.off("load", updateRoute);
    };
  }, [
    routeGeometry,
    vehicleLocation,
    citizenLocation,
    isLive,
    mapReady,
  ]);

  // Update citizen and truck markers.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    if (citizenLocation) {
      if (!citizenMarker.current) {
        const element = document.createElement("div");

        element.style.cssText =
          "width:20px;height:20px;background:#2563EB;border:3px solid white;border-radius:50%;box-shadow:0 1px 5px #0006;";

        citizenMarker.current = new mapboxgl.Marker({ element })
          .setLngLat([
            citizenLocation.longitude,
            citizenLocation.latitude,
          ])
          .setPopup(new mapboxgl.Popup().setText("Your location"))
          .addTo(map);
      }

      citizenMarker.current.setLngLat([
        citizenLocation.longitude,
        citizenLocation.latitude,
      ]);
    } else {
      citizenMarker.current?.remove();
      citizenMarker.current = null;
    }

    if (vehicleLocation) {
      if (!vehicleMarker.current) {
        const element = document.createElement("div");

        element.style.cssText = `
          width:36px;height:36px;background:${isLive ? "#16A34A" : "#6B7280"};
          border:3px solid white;border-radius:50%;display:flex;
          align-items:center;justify-content:center;
          font-size:12px;font-weight:bold;color:white;
          box-shadow:0 1px 5px #0006;
        `;

        element.textContent = "TR";

        vehicleMarker.current = new mapboxgl.Marker({ element })
          .setLngLat([
            vehicleLocation.longitude,
            vehicleLocation.latitude,
          ])
          .addTo(map);
      }

      vehicleMarker.current.setLngLat([
        vehicleLocation.longitude,
        vehicleLocation.latitude,
      ]);

      vehicleMarker.current.setPopup(
        new mapboxgl.Popup().setText(
          `${plateNumber ?? "Collection Truck"} · ${
            isLive ? `Live · ${speed ?? 0} km/h` : "Last recorded location"
          }`,
        ),
      );
    } else {
      vehicleMarker.current?.remove();
      vehicleMarker.current = null;
    }
  }, [citizenLocation, vehicleLocation, isLive, plateNumber, speed, mapReady]);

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
