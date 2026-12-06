import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Linking,
  Platform,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import Mapbox from "@rnmapbox/maps";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActiveNavigation } from "@/components/ActiveNavigation";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import { Screen } from "@/components/ui/Screen";
import { useDriverMap } from "@/hooks/useDriverMap";
import { getMyRoute, type DriverStop } from "@/services/myRoute";
import { endVehicleTrip, getMyVehicle } from "@/services/vehicle";
import { markStopArrived } from "@/services/visits";
import { useTrip } from "@/stores/trip";
import { colors, radii, spacing, typography } from "@/theme";

const EMPTY_STOPS: DriverStop[] = [];

type ArriveVars = { id: string; order: number };
type PermissionState = "unknown" | "granted" | "denied";

export default function TripScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const compact = width < 360;

  const active = useTrip((s) => s.active);
  const currentStopIndex = useTrip((s) => s.currentStopIndex);
  const arrivedStopOrders = useTrip((s) => s.arrivedStopOrders);
  const routeComplete = useTrip((s) => s.routeComplete);
  const liveFix = useTrip((s) => s.liveFix);
  const gpsDenied = useTrip((s) => s.gpsDenied);
  const markArrived = useTrip((s) => s.markArrived);
  const stopTrip = useTrip((s) => s.stop);

  const [permission, setPermission] = useState<PermissionState>(
    Platform.OS === "android" ? "unknown" : "granted",
  );

  useEffect(() => {
    if (Platform.OS !== "android") return;
    let cancelled = false;
    const request = async () => {
      try {
        const granted = await Mapbox.requestAndroidLocationPermissions();
        if (!cancelled) setPermission(granted ? "granted" : "denied");
      } catch (error) {
        console.error("[trip] location permission request failed", error);
        if (!cancelled) setPermission("denied");
      }
    };
    void request();
    return () => {
      cancelled = true;
    };
  }, []);

  const routeQuery = useQuery({
    queryKey: ["routes", "me"],
    queryFn: getMyRoute,
  });
  const vehicleQuery = useQuery({
    queryKey: ["vehicles", "me"],
    queryFn: getMyVehicle,
  });

  const route = routeQuery.data;
  const stops = route?.stops ?? EMPTY_STOPS;

  const sortedStops = useMemo(
    () => [...stops].sort((a, b) => a.order - b.order),
    [stops],
  );

  const tripMap = useDriverMap(stops, vehicleQuery.data?.lastLocation ?? null);

  const arriveMutation = useMutation({
    mutationFn: (vars: ArriveVars) => markStopArrived(vars.id),
    onSuccess: (_data, vars) => {
      const latestStops =
        queryClient.getQueryData<{ stops: DriverStop[] }>(["routes", "me"])
          ?.stops ?? stops;
      if (latestStops.length > 0) {
        markArrived(vars.id, vars.order, latestStops.length);
      }
      queryClient.invalidateQueries({ queryKey: ["visits"] });
      queryClient.invalidateQueries({ queryKey: ["routes", "me"] });
    },
  });

  const nextStop = useMemo(
    () => sortedStops.find((s) => !arrivedStopOrders.includes(s.order)) ?? null,
    [sortedStops, arrivedStopOrders],
  );

  const origin = useMemo(
    () => liveFix ?? tripMap?.driver ?? null,
    [liveFix, tripMap?.driver],
  );

  const destination = useMemo(() => {
    if (!nextStop || nextStop.latitude == null || nextStop.longitude == null)
      return null;
    return { latitude: nextStop.latitude, longitude: nextStop.longitude };
  }, [nextStop]);

  const handleArrived = () => {
    if (!nextStop || arriveMutation.isPending) return;

    console.log("[Trip] Confirming arrival:", nextStop.name);

    arriveMutation.mutate({
      id: nextStop.id,
      order: nextStop.order,
    });
  };

  const [endingTrip, setEndingTrip] = useState(false);

  const handleEndTrip = async () => {
    if (endingTrip) return;

    setEndingTrip(true);

    try {
      // First end the trip in the backend
      await endVehicleTrip();

      // Only stop local tracking after backend success
      stopTrip();

      void queryClient.invalidateQueries({ queryKey: ["vehicles", "me"] });

      router.replace("/(app)");
    } catch (error) {
      Alert.alert(
        "Unable to End Trip",
        error instanceof Error ? error.message : "Something went wrong.",
      );
    } finally {
      setEndingTrip(false);
    }
  };

  const openAppSettings = () => {
    Alert.alert(
      "Precise location required",
      'Turn-by-turn navigation needs your precise location. Open Settings, tap Permissions → Location, and choose "Precise".',
      [
        { text: "Cancel", style: "cancel" },
        { text: "Open Settings", onPress: () => void Linking.openSettings() },
      ],
    );
  };

  if (Platform.OS === "web") {
    return (
      <Screen scroll>
        <View style={{ padding: spacing.lg }}>
          <Text style={{ ...typography.heading, color: colors.textPrimary }}>
            Navigation is mobile only
          </Text>
          <Text
            style={{
              ...typography.body,
              color: colors.textSecondary,
              marginTop: spacing.sm,
            }}
          >
            Open this screen on the Android build to use turn-by-turn guidance.
          </Text>
          <PrimaryButton
            label="Back to Home"
            onPress={() => router.replace("/(app)")}
            style={{ marginTop: spacing.lg }}
          />
        </View>
      </Screen>
    );
  }

  if (!active) {
    return (
      <Screen scroll>
        <View style={{ padding: spacing.lg, alignItems: "center" }}>
          <Text style={{ ...typography.heading, color: colors.textPrimary }}>
            Trip not started
          </Text>
          <Text
            style={{
              ...typography.body,
              color: colors.textSecondary,
              marginTop: spacing.sm,
              textAlign: "center",
            }}
          >
            Start a trip from the home screen to begin navigation.
          </Text>
          <PrimaryButton
            label="Back to Home"
            onPress={() => router.replace("/(app)")}
            style={{ marginTop: spacing.lg }}
          />
        </View>
      </Screen>
    );
  }

  if (permission === "unknown") {
    return (
      <Screen scroll>
        <View style={{ padding: spacing.lg }}>
          <Text style={{ ...typography.body, color: colors.textSecondary }}>
            Requesting location permission…
          </Text>
        </View>
      </Screen>
    );
  }

  if (permission === "denied") {
    return (
      <Screen scroll>
        <View style={{ padding: spacing.lg, alignItems: "center" }}>
          <Text style={{ fontSize: 48 }}>📍</Text>
          <Text
            style={{
              ...typography.heading,
              color: colors.textPrimary,
              marginTop: spacing.md,
              textAlign: "center",
            }}
          >
            Location permission needed
          </Text>
          <Text
            style={{
              ...typography.body,
              color: colors.textSecondary,
              marginTop: spacing.sm,
              textAlign: "center",
            }}
          >
            Turn-by-turn navigation needs access to your location. Enable
            Precise location in Settings and try again.
          </Text>
          <PrimaryButton
            label="Open Settings"
            onPress={openAppSettings}
            style={{ marginTop: spacing.lg }}
          />
          <PrimaryButton
            label="Back to Home"
            onPress={() => router.replace("/(app)")}
            style={{ marginTop: spacing.sm }}
          />
        </View>
      </Screen>
    );
  }

  if (routeComplete) {
    return (
      <Screen scroll>
        <View
          style={{
            padding: spacing.lg,
            alignItems: "center",
            marginTop: spacing.xl,
          }}
        >
          <Text style={{ fontSize: 56 }}>✅</Text>
          <Text
            style={{
              ...typography.heading,
              color: colors.textPrimary,
              marginTop: spacing.md,
            }}
          >
            Route Complete
          </Text>
          <Text
            style={{
              ...typography.body,
              color: colors.textSecondary,
              marginTop: spacing.sm,
              textAlign: "center",
            }}
          >
            All {stops.length} stops served today. Well done.
          </Text>
          <PrimaryButton
            label={endingTrip ? "Ending Trip..." : "End Trip"}
            onPress={() => void handleEndTrip()}
            style={{ marginTop: spacing.lg }}
          />
        </View>
      </Screen>
    );
  }

  if (!origin || !destination) {
    return (
      <Screen scroll>
        <View style={{ padding: spacing.lg }}>
          <Text style={{ ...typography.body, color: colors.textSecondary }}>
            {gpsDenied
              ? "GPS unavailable — waiting for signal…"
              : "Waiting for GPS and stop data…"}
          </Text>
        </View>
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ActiveNavigation
        key={`stop-${nextStop?.order ?? currentStopIndex}`}
        origin={origin}
        destination={destination}
        simulate={false}
        profile="driving"
        onArrive={handleArrived}
      />

      {gpsDenied ? (
        <View
          style={{
            position: "absolute",
            top: insets.top + spacing.md,
            left: spacing.md,
            right: spacing.md,
            backgroundColor: "#FEF3C7",
            borderRadius: radii.md,
            padding: spacing.md,
          }}
        >
          <Text style={{ color: "#92400E", fontWeight: "700" }}>
            GPS signal lost
          </Text>
          <Text style={{ color: "#92400E", marginTop: 4, fontSize: 12 }}>
            Move to an open area or check the emulator's location settings.
          </Text>
        </View>
      ) : null}

      <View
        style={{
          position: "absolute",
          left: spacing.md,
          right: spacing.md,
          bottom: spacing.lg + insets.bottom,
          backgroundColor: colors.card,
          borderRadius: radii.lg,
          padding: compact ? spacing.md : spacing.lg,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.15,
          shadowRadius: 16,
          elevation: 10,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            gap: spacing.sm,
          }}
        >
          <Text
            style={{
              ...typography.caption,
              color: colors.primary,
              fontWeight: "700",
            }}
          >
            STOP {Math.min(arrivedStopOrders.length + 1, stops.length)} OF{" "}
            {stops.length}
          </Text>
          {route?.routeName ? (
            <Text
              style={{ ...typography.caption, color: colors.textSecondary }}
              numberOfLines={1}
            >
              {route.routeName}
            </Text>
          ) : null}
        </View>

        <Text
          style={{
            ...typography.heading,
            fontSize: compact ? 18 : typography.heading.fontSize,
            lineHeight: compact ? 24 : typography.heading.lineHeight,
            color: colors.textPrimary,
            marginTop: spacing.xs,
          }}
          numberOfLines={2}
        >
          {nextStop?.name ?? "Next stop"}
        </Text>

        <Text
          style={{
            ...typography.body,
            color: colors.textSecondary,
            marginTop: spacing.xs,
          }}
          numberOfLines={1}
        >
          {origin.latitude.toFixed(5)}, {origin.longitude.toFixed(5)}
        </Text>

        <PrimaryButton
          label={arriveMutation.isPending ? "Saving…" : "Arrived at Stop"}
          onPress={handleArrived}
          style={{ marginTop: spacing.md }}
        />
      </View>
    </View>
  );
}
