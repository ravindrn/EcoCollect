
import { useEffect, useRef, useState } from "react";
import { View, Text, Pressable } from "react-native";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";

import type { ComplaintLocation } from "../../types/complaint";

type Props = {
  initialLocation?: ComplaintLocation | null;
  onConfirm: (location: ComplaintLocation) => void;
  onCancel: () => void;
};

const DEFAULT_LOCATION: ComplaintLocation = {
  latitude: 6.0535,
  longitude: 80.221,
};

const mapboxToken = process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN;

export function ComplaintMap({
  initialLocation,
  onConfirm,
  onCancel,
}: Props) {
  const mapContainer = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markerRef = useRef<mapboxgl.Marker | null>(null);

  const [selected, setSelected] =
    useState<ComplaintLocation | null>(
      initialLocation ?? null
    );

  const center = initialLocation ?? DEFAULT_LOCATION;

  // Create the Mapbox map and handle map clicks.
  useEffect(() => {
    if (!mapContainer.current || !mapboxToken) return;

    mapboxgl.accessToken = mapboxToken;

    const map = new mapboxgl.Map({
      container: mapContainer.current,
      style: "mapbox://styles/mapbox/streets-v12",
      center: [center.longitude, center.latitude],
      zoom: 13,
    });

    map.addControl(new mapboxgl.NavigationControl(), "top-right");

    map.on("click", (event) => {
      setSelected({
        latitude: event.lngLat.lat,
        longitude: event.lngLat.lng,
      });
    });

    mapRef.current = map;

    return () => {
      markerRef.current?.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update the selected location marker.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!selected) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }

    if (!markerRef.current) {
      const element = document.createElement("div");

      element.style.cssText = `
        width:22px;
        height:22px;
        border-radius:50%;
        background:#047857;
        border:3px solid white;
        box-shadow:0 2px 8px #0005;
      `;

      markerRef.current = new mapboxgl.Marker({
        element,
        anchor: "center",
      }).addTo(map);
    }

    markerRef.current.setLngLat([
      selected.longitude,
      selected.latitude,
    ]);
  }, [selected]);

  if (!mapboxToken) {
    return (
      <View className="flex-1 p-4">
        <Text>Mapbox access token is missing.</Text>
      </View>
    );
  }

  return (
    <View className="flex-1 gap-4 rounded-2xl bg-white p-4">
      <View className="gap-1">
        <Text className="text-xl font-bold text-slate-900">
          Choose Location
        </Text>

        <Text className="text-sm text-slate-500">
          Click on the map to mark the complaint location.
        </Text>
      </View>

      <View className="h-[350px] overflow-hidden rounded-2xl border border-slate-200">
        <div
          ref={mapContainer}
          style={{
            width: "100%",
            height: "100%",
            minHeight: 350,
          }}
        />
      </View>

      <View className="rounded-xl bg-emerald-50 p-3">
        <Text className="mb-1 text-sm font-semibold text-emerald-800">
          Selected Coordinates
        </Text>

        <Text className="text-sm text-slate-700">
          {selected
            ? `${selected.latitude.toFixed(5)}, ${selected.longitude.toFixed(5)}`
            : "Click the map to select a location"}
        </Text>
      </View>

      <View className="flex-row gap-3">
        <Pressable
          onPress={onCancel}
          className="flex-1 items-center rounded-xl border border-slate-300 bg-white px-4 py-3"
        >
          <Text className="font-semibold text-slate-700">
            Cancel
          </Text>
        </Pressable>

        <Pressable
          disabled={!selected}
          onPress={() => {
            if (selected) onConfirm(selected);
          }}
          className={`flex-1 items-center rounded-xl px-4 py-3 ${
            selected ? "bg-emerald-700" : "bg-slate-300"
          }`}
        >
          <Text className="font-semibold text-white">
            Confirm Location
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
