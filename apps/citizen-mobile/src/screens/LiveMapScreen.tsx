import { useEffect, useMemo, useRef } from "react";
import { Text, View } from "react-native";
import { ScreenContainer } from "../components/ScreenContainer";
import { AppHeader } from "../components/AppHeader";
import { LiveVehicleMap } from "../components/LiveVehicleMap";
import { useAuth } from "../contexts/AuthContext";
import { useLiveVehicle } from "../hooks/useLiveVehicle";

export function LiveMapScreen() {
  const { user } = useAuth();
  const areaId = user?.areaId ?? undefined;
  const { data, error, loading } = useLiveVehicle(areaId);

  if (!areaId) {
    return (
      <ScreenContainer>
        <AppHeader onNotificationPress={() => {}} />
        <View className="flex-1 items-center justify-center px-6">
          <Text className="mb-2 text-2xl font-bold text-slate-900">No route yet</Text>
          <Text className="text-center text-sm text-slate-500">
            Register with a place to see the truck on your route.
          </Text>
        </View>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      <AppHeader onNotificationPress={() => {}} />
      <View className="flex-1 px-5 pb-4">
        {/* Header card */}
        <View className="mt-4 rounded-2xl border border-emerald-100 bg-emerald-50 p-4">
          <Text className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            {data?.area.name ?? "Your route"}
          </Text>
          <Text className="mt-1 text-lg font-extrabold text-slate-900">
            {data?.scheduledToday
              ? `Collecting today at ${data.schedule?.startTime ?? "—"}`
              : "No collection today"}
          </Text>
          {data?.vehicle && (
            <Text className="mt-1 text-sm text-slate-600">
              🚛 {data.vehicle.plateNumber} · {data.vehicle.name ?? "Tractor"}
            </Text>
          )}
        </View>

        {/* Live status */}
        <View className="mt-3 flex-row items-center gap-2">
          <View className={`h-2.5 w-2.5 rounded-full ${data?.isLive ? "bg-emerald-500" : "bg-slate-300"}`} />
          <Text className="text-sm font-semibold text-slate-700">
            {loading ? "Loading…" : error ? "Connection problem" : data?.isLive
              ? `Live · updated ${timeAgo(data.location?.recordedAt)}`
              : "Truck not currently transmitting"}
          </Text>
        </View>

        {/* Map — platform-aware */}
        <View className="mt-3 flex-1 overflow-hidden rounded-2xl border border-gray-200 bg-white">
          {data?.location ? (
            <LiveVehicleMap
              latitude={data.location.latitude}
              longitude={data.location.longitude}
              isLive={data.isLive}
              plateNumber={data.vehicle?.plateNumber}
              speed={data.location.speed}
            />
          ) : (
            <View className="flex-1 items-center justify-center">
              <Text className="text-sm text-slate-500">No location data yet</Text>
            </View>
          )}
        </View>

        {error && (
          <View className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3">
            <Text className="text-sm text-red-700">
              Could not load live location. Retrying automatically every 3 seconds.
            </Text>
          </View>
        )}
      </View>
    </ScreenContainer>
  );
}

function timeAgo(iso?: string): string {
  if (!iso) return "just now";
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const s = Math.floor(diff / 1000);
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  return `${m}m ago`;
}