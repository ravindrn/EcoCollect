
import { useState } from "react";
import { View, Text, Pressable } from "react-native";
import Mapbox from "@rnmapbox/maps";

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

export function ComplaintMap({
  initialLocation,
  onConfirm,
  onCancel,
}: Props) {
  const [selected, setSelected] =
    useState<ComplaintLocation | null>(
      initialLocation ?? null
    );

  const center = initialLocation ?? DEFAULT_LOCATION;

  return (
    <View className="flex-1 gap-4 rounded-2xl bg-white p-4">
      <View className="gap-1">
        <Text className="text-xl font-bold text-slate-900">
          Choose Location
        </Text>

        <Text className="text-sm text-slate-500">
          Tap the map to select the complaint location.
        </Text>
      </View>

      <View className="h-[350px] overflow-hidden rounded-2xl border border-slate-200">
        <Mapbox.MapView
          style={{ flex: 1 }}
          styleURL={Mapbox.StyleURL.Street}
          onPress={(event) => {
            const [longitude, latitude] =
              event.geometry.coordinates;

            setSelected({ latitude, longitude });
          }}
        >
          <Mapbox.Camera
            zoomLevel={13}
            centerCoordinate={[
              center.longitude,
              center.latitude,
            ]}
          />

          {selected && (
            <Mapbox.PointAnnotation
              id="complaint-location"
              coordinate={[
                selected.longitude,
                selected.latitude,
              ]}
            >
              <View
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  backgroundColor: "#059669",
                  borderWidth: 3,
                  borderColor: "#FFFFFF",
                }}
              />
            </Mapbox.PointAnnotation>
          )}
        </Mapbox.MapView>
      </View>

      <View className="rounded-xl bg-emerald-50 p-3">
        <Text className="mb-1 text-sm font-semibold text-emerald-800">
          Selected Coordinates
        </Text>

        <Text className="text-sm text-slate-700">
          {selected
            ? `${selected.latitude.toFixed(5)}, ${selected.longitude.toFixed(5)}`
            : "No location selected yet"}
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
