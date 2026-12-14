import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import * as Location from "expo-location";

import { ScreenContainer } from "../components/ScreenContainer";
import { AppHeader } from "../components/AppHeader";
import { LiveVehicleMap } from "../components/LiveVehicleMap";
import { useAuth } from "../contexts/AuthContext";
import { useLiveVehicle } from "../hooks/useLiveVehicle";
import { useCollectionRoute } from "../hooks/useCollectionRoute";

type CitizenLocation = {
  latitude: number;
  longitude: number;
};

export function LiveMapScreen() {
  const { user } = useAuth();
  const areaId = user?.areaId ?? undefined;

  const { data, error, loading } = useLiveVehicle(areaId);

  const routePoints = (data?.route?.stops ?? []).map((stop) => ({
    latitude: stop.place.latitude,
    longitude: stop.place.longitude,
  }));

  const { geometry: routeGeometry, error: routeError } =
    useCollectionRoute(routePoints);

  const [citizenLocation, setCitizenLocation] =
    useState<CitizenLocation | null>(null);

  const [locationStatus, setLocationStatus] = useState<
    "loading" | "available" | "denied" | "unavailable"
  >("loading");

  // Get and continuously update the citizen's current GPS location.
  useEffect(() => {
    let active = true;
    let subscription: Location.LocationSubscription | null = null;

    async function startLocationTracking() {
      try {
        const permission = await Location.requestForegroundPermissionsAsync();

        if (!active) return;

        if (permission.status !== "granted") {
          setLocationStatus("denied");
          return;
        }

        let gotLocation = false;

        // Get the initial location.
        try {
          const position = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });

          if (!active) return;

          setCitizenLocation({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          });

          setLocationStatus("available");
          gotLocation = true;
        } catch {
          // Continue and try watching for a GPS update.
        }

        if (!active) return;

        // Keep updating the citizen's location.
        try {
          const watcher = await Location.watchPositionAsync(
            {
              accuracy: Location.Accuracy.Balanced,
              timeInterval: 5000,
              distanceInterval: 5,
            },
            (position) => {
              if (!active) return;

              setCitizenLocation({
                latitude: position.coords.latitude,
                longitude: position.coords.longitude,
              });

              setLocationStatus("available");
            },
          );

          if (active) {
            subscription = watcher;
          } else {
            watcher.remove();
          }
        } catch {
          if (active && !gotLocation) {
            setLocationStatus("unavailable");
          }
        }
      } catch {
        if (active) {
          setLocationStatus("unavailable");
        }
      }
    }

    void startLocationTracking();

    return () => {
      active = false;
      subscription?.remove();
    };
  }, []);

  return (
    <ScreenContainer>
      <AppHeader onNotificationPress={() => {}} />

      <View className="flex-1 px-5 pb-4">
        {/* Area information */}
        <View className="mt-4 rounded-2xl border border-emerald-100 bg-emerald-50 p-4">
          <Text className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            {data?.area.name ?? "EcoCollect Live Map"}
          </Text>

          <Text className="mt-1 text-lg font-extrabold text-slate-900">
            {!areaId
              ? "No collection area assigned"
              : data?.scheduledToday
                ? `Collecting today at ${data.schedule?.startTime ?? "—"}`
                : "No collection today"}
          </Text>

          {!areaId ? (
            <Text className="mt-1 text-sm text-slate-600">
              Your current location is shown below. Register with a collection
              area to see your assigned truck.
            </Text>
          ) : data?.vehicle ? (
            <Text className="mt-1 text-sm text-slate-600">
              🚛 {data.vehicle.plateNumber} · {data.vehicle.name ?? "Tractor"}
            </Text>
          ) : null}
        </View>

        {/* Citizen GPS status */}
        <View className="mt-3 flex-row items-center gap-2">
          <View
            className={`h-2.5 w-2.5 rounded-full ${
              locationStatus === "available"
                ? "bg-blue-500"
                : locationStatus === "denied" ||
                    locationStatus === "unavailable"
                  ? "bg-red-500"
                  : "bg-slate-300"
            }`}
          />

          <Text className="text-sm font-semibold text-slate-700">
            {locationStatus === "available"
              ? "Your location is available"
              : locationStatus === "denied"
                ? "Location permission denied"
                : locationStatus === "unavailable"
                  ? "Could not get your location"
                  : "Getting your current location..."}
          </Text>
        </View>

        {/* Tractor GPS status */}
        {areaId && (
          <View className="mt-2 flex-row items-center gap-2">
            <View
              className={`h-2.5 w-2.5 rounded-full ${
                data?.isLive ? "bg-emerald-500" : "bg-slate-300"
              }`}
            />

            <Text className="text-sm font-semibold text-slate-700">
              {loading
                ? "Loading truck location..."
                : error
                  ? "Truck connection problem"
                  : data?.isLive
                    ? `Truck live · updated ${timeAgo(data.location?.recordedAt)}`
                    : "Truck not currently transmitting"}
            </Text>
          </View>
        )}

        {/* Map */}
        <View className="mt-3 flex-1 overflow-hidden rounded-2xl border border-gray-200 bg-white">
          {citizenLocation || data?.location || routeGeometry ? (
            <LiveVehicleMap
              citizenLocation={citizenLocation}
              vehicleLocation={data?.location ?? null}
              isLive={data?.isLive ?? false}
              plateNumber={data?.vehicle?.plateNumber}
              speed={data?.location?.speed}
              routeGeometry={routeGeometry}
            />
          ) : (
            <View className="flex-1 items-center justify-center px-6">
              <Text className="text-center text-sm text-slate-500">
                {locationStatus === "denied"
                  ? "Allow location permission in your device settings to see your current location."
                  : locationStatus === "unavailable"
                    ? "Your current location is unavailable. Please check your GPS and try again."
                    : "Waiting for your current location..."}
              </Text>
            </View>
          )}
        </View>

        {error && areaId && (
          <View className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3">
            <Text className="text-sm text-red-700">
              Could not load the truck location. Retrying automatically every 3
              seconds.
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
  const seconds = Math.floor(diff / 1000);

  if (seconds < 5) return "just now";
  if (seconds < 60) return `${seconds}s ago`;

  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ago`;
}
