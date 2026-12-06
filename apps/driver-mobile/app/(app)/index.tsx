import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import { Screen } from "@/components/ui/Screen";
import { Skeleton } from "@/components/ui/Skeleton";
import { useAppTheme } from "@/hooks/useAppTheme";
import { useDriverMap } from "@/hooks/useDriverMap";
import { getMyProfile } from "@/services/profile";
import { getMyRoute } from "@/services/myRoute";
import { getMyVehicle, startVehicleTrip } from "@/services/vehicle";
import { getNotifications } from "@/services/notifications";
import { fixtureShift } from "@/services/shiftStats";
import { useTrip } from "@/stores/trip";
import { clearGpsQueue } from "@/services/gpsQueue";

const EMPTY_STOPS: never[] = [];

export default function HomeScreen() {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const compact = width < 360;
  const [startingTrip, setStartingTrip] = useState(false);

  const tripActive = useTrip((s) => s.active);
  const currentStopIndex = useTrip((s) => s.currentStopIndex);
  const arrivedStopOrders = useTrip((s) => s.arrivedStopOrders);

  const profileQuery = useQuery({
    queryKey: ["users", "me"],
    queryFn: getMyProfile,
  });
  const vehicleQuery = useQuery({
    queryKey: ["vehicles", "me"],
    queryFn: getMyVehicle,
  });
  const routeQuery = useQuery({
    queryKey: ["routes", "me"],
    queryFn: getMyRoute,
  });
  const notificationsQuery = useQuery({
    queryKey: ["notifications"],
    queryFn: () => getNotifications(),
    refetchInterval: 15000,
  });

  const profile = profileQuery.data;
  const vehicle = vehicleQuery.data;
  const route = routeQuery.data;
  const stops = route?.stops ?? EMPTY_STOPS;
  const lastLocation = vehicle?.lastLocation ?? null;

  const tripMap = useDriverMap(stops, lastLocation);
  const shift = fixtureShift();
  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;

  const fullName = useMemo(
    () => profile?.profile?.fullName || profile?.email || "Driver",
    [profile],
  );
  const firstName = useMemo(
    () => fullName.split(/\s+/).slice(-1)[0] ?? fullName,
    [fullName],
  );
  const initial = firstName.charAt(0).toUpperCase();

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const sortedStops = useMemo(
    () => [...stops].sort((a, b) => a.order - b.order),
    [stops],
  );

  const stopsCompleted = arrivedStopOrders.length;
  const nextStop = useMemo(
    () => sortedStops.find((s) => !arrivedStopOrders.includes(s.order)) ?? null,
    [sortedStops, arrivedStopOrders],
  );
  const nextStopName = nextStop?.name ?? "—";
  const remaining = Math.max(0, stops.length - stopsCompleted);

  const startTrip = async () => {
    if (startingTrip) return;

    // Already active? Just resume navigation.
    if (useTrip.getState().active) {
      router.push("/trip");
      return;
    }

    setStartingTrip(true);

    try {
      // Remove GPS points left from previous trips
      clearGpsQueue();

      // Start trip in backend first
      await startVehicleTrip();

      // Start local GPS tracking after backend success
      useTrip.getState().start();

      router.push("/trip");
    } catch (error) {
      Alert.alert(
        "Unable to Start Trip",
        error instanceof Error ? error.message : "Something went wrong.",
      );
    } finally {
      setStartingTrip(false);
    }
  };

  const openPickups = () => router.push("/pickups");
  const openNotifications = () => router.push("/notifications");

  return (
    <Screen>
      {/* Header */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingVertical: theme.spacing.sm,
          paddingLeft: 56, // leave room for the floating ☰ button
          flexWrap: "wrap",
          rowGap: theme.spacing.sm,
        }}
      >
        <View style={{ flexShrink: 1, minWidth: 0 }}>
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.textSecondary,
            }}
          >
            {greeting},
          </Text>
          <Text
            style={{
              ...theme.typography.title,
              color: theme.colors.textPrimary,
              marginTop: 2,
            }}
            numberOfLines={1}
          >
            {firstName} 👋
          </Text>
        </View>

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: theme.spacing.sm,
          }}
        >
          <Pressable
            onPress={openNotifications}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Notifications"
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: theme.colors.card,
              borderWidth: 1,
              borderColor: theme.colors.border,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text pointerEvents="none" style={{ fontSize: 20 }}>
              🔔
            </Text>
            {unreadCount > 0 ? (
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  top: 6,
                  right: 6,
                  minWidth: 16,
                  height: 16,
                  borderRadius: 8,
                  backgroundColor: "#DC2626",
                  alignItems: "center",
                  justifyContent: "center",
                  paddingHorizontal: 3,
                }}
              >
                <Text
                  style={{ color: "#FFF", fontSize: 10, fontWeight: "800" }}
                >
                  {unreadCount}
                </Text>
              </View>
            ) : null}
          </Pressable>

          <View
            style={{
              width: 52,
              height: 52,
              borderRadius: 26,
              backgroundColor: theme.colors.primary,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: "#FFF", fontSize: 22, fontWeight: "800" }}>
              {initial}
            </Text>
          </View>
        </View>
      </View>

      {/* Hero card */}
      <View
        style={{
          marginTop: theme.spacing.lg,
          backgroundColor: theme.colors.primary,
          borderRadius: theme.radii.xl,
          padding: compact ? theme.spacing.md : theme.spacing.lg,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            position: "absolute",
            right: -40,
            top: -40,
            width: 160,
            height: 160,
            borderRadius: 80,
            backgroundColor: "rgba(255,255,255,0.12)",
          }}
        />
        <Text
          style={{
            ...theme.typography.caption,
            color: "#CCFBF1",
            fontWeight: "700",
          }}
        >
          {route?.routeName?.toUpperCase() ?? "TODAY’S ROUTE"}
        </Text>
        <Text
          style={{
            ...theme.typography.display,
            fontSize: compact ? 26 : theme.typography.display.fontSize,
            lineHeight: compact ? 34 : theme.typography.display.lineHeight,
            color: "#FFFFFF",
            marginTop: theme.spacing.xs,
          }}
          numberOfLines={2}
        >
          {tripActive
            ? `Stop ${Math.min(stopsCompleted + 1, stops.length || 1)} of ${stops.length}`
            : (route?.routeName ?? "No route today")}
        </Text>
        {route ? (
          <Text
            style={{
              ...theme.typography.body,
              color: "#E0F2F1",
              marginTop: theme.spacing.xs,
            }}
            numberOfLines={2}
          >
            {route.startTime} ·{" "}
            {vehicle?.plateNumber ?? route.vehicle.plateNumber} · {stops.length}{" "}
            stops
          </Text>
        ) : null}

        {route ? (
          <Pressable
            onPress={() => void startTrip()}
            disabled={startingTrip}
            style={{
              marginTop: theme.spacing.lg,
              backgroundColor: "#FFFFFF",
              paddingVertical: theme.spacing.md,
              borderRadius: theme.radii.lg,
              alignItems: "center",
              opacity: startingTrip ? 0.6 : 1,
            }}
          >
            <Text
              style={{
                color: theme.colors.primary,
                fontWeight: "800",
                fontSize: 16,
              }}
            >
              {startingTrip
                ? "Starting Trip..."
                : tripActive
                  ? "Resume Trip"
                  : "Start Trip"}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {/* Stats row */}
      <View
        style={{
          flexDirection: "row",
          gap: theme.spacing.sm,
          marginTop: theme.spacing.lg,
        }}
      >
        <StatTile
          label="Stops"
          value={`${stopsCompleted}/${stops.length || 0}`}
          compact={compact}
        />
        <StatTile
          label="Distance"
          value={`${shift.distanceKm.toFixed(1)} km`}
          compact={compact}
        />
        <StatTile
          label="Speed"
          value={`${shift.currentSpeedKmh} km/h`}
          compact={compact}
        />
      </View>

      {/* Next stop card */}
      {route ? (
        <View style={{ marginTop: theme.spacing.lg }}>
          <Card>
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textSecondary,
              }}
            >
              Next stop
            </Text>
            <Text
              style={{
                ...theme.typography.heading,
                color: theme.colors.textPrimary,
                marginTop: 4,
              }}
              numberOfLines={2}
            >
              {nextStopName}
            </Text>
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textSecondary,
                marginTop: theme.spacing.xs,
              }}
            >
              {remaining} stop{remaining === 1 ? "" : "s"} remaining
            </Text>
            <View
              style={{
                flexDirection: "row",
                gap: theme.spacing.sm,
                marginTop: theme.spacing.md,
              }}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <PrimaryButton label="View Pickups" onPress={openPickups} />
              </View>
            </View>
          </Card>
        </View>
      ) : null}

      {/* Loading / error / empty states */}
      {profileQuery.isPending || routeQuery.isPending ? (
        <Card>
          <Skeleton label={t("routeLoading")} lines={2} />
        </Card>
      ) : null}

      {profileQuery.isError ? (
        <Card>
          <ErrorState
            error={profileQuery.error}
            onRetry={() => void profileQuery.refetch()}
          />
        </Card>
      ) : null}

      {routeQuery.isError ? (
        <Card>
          <ErrorState
            error={routeQuery.error}
            onRetry={() => void routeQuery.refetch()}
          />
        </Card>
      ) : null}

      {routeQuery.isSuccess && !route && !vehicle ? (
        <Card>
          <EmptyState title={t("routeEmpty")} body={t("emptyRouteBody")} />
        </Card>
      ) : null}
    </Screen>
  );
}

function StatTile({
  label,
  value,
  compact,
}: {
  label: string;
  value: string;
  compact: boolean;
}) {
  const theme = useAppTheme();
  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        backgroundColor: theme.colors.card,
        borderRadius: theme.radii.md,
        paddingVertical: theme.spacing.md,
        paddingHorizontal: compact ? 4 : theme.spacing.sm,
        borderWidth: 1,
        borderColor: theme.colors.border,
        alignItems: "center",
      }}
    >
      <Text
        numberOfLines={1}
        style={{
          ...theme.typography.caption,
          color: theme.colors.textSecondary,
        }}
      >
        {label}
      </Text>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
        style={{
          ...theme.typography.bodyStrong,
          fontSize: compact ? 13 : theme.typography.bodyStrong.fontSize,
          color: theme.colors.textPrimary,
          marginTop: 2,
          textAlign: "center",
        }}
      >
        {value}
      </Text>
    </View>
  );
}
