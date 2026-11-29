import { useMemo } from 'react'
import { Platform, Text, View } from 'react-native'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { ActiveNavigation } from '@/components/ActiveNavigation'
import { PrimaryButton } from '@/components/ui/PrimaryButton'
import { Screen } from '@/components/ui/Screen'
import { useDriverMap } from '@/hooks/useDriverMap'
import { getMyRoute, type DriverStop } from '@/services/myRoute'
import { getMyVehicle } from '@/services/vehicle'
import { markStopArrived } from '@/services/visits'
import { useTrip } from '@/stores/trip'
import { colors, radii, spacing, typography } from '@/theme'

const EMPTY_STOPS: DriverStop[] = []

type ArriveVars = { id: string; order: number }

export default function TripScreen() {
  const router = useRouter()
  const queryClient = useQueryClient()

  const active = useTrip((s) => s.active)
  const currentStopIndex = useTrip((s) => s.currentStopIndex)
  const arrivedStopOrders = useTrip((s) => s.arrivedStopOrders)
  const routeComplete = useTrip((s) => s.routeComplete)
  const liveFix = useTrip((s) => s.liveFix)
  const markArrived = useTrip((s) => s.markArrived)
  const stopTrip = useTrip((s) => s.stop)

  const routeQuery = useQuery({ queryKey: ['routes', 'me'], queryFn: getMyRoute })
  const vehicleQuery = useQuery({ queryKey: ['vehicles', 'me'], queryFn: getMyVehicle })

  const route = routeQuery.data
  const stops = route?.stops ?? EMPTY_STOPS

  const sortedStops = useMemo(
    () => [...stops].sort((a, b) => a.order - b.order),
    [stops],
  )

  const tripMap = useDriverMap(stops, vehicleQuery.data?.lastLocation ?? null)

  const arriveMutation = useMutation({
    mutationFn: (vars: ArriveVars) => markStopArrived(vars.id),
    onSuccess: (_data, vars) => {
      const latestStops =
        queryClient.getQueryData<{ stops: DriverStop[] }>(['routes', 'me'])?.stops ?? stops
      if (latestStops.length > 0) {
        markArrived(vars.id, vars.order, latestStops.length)
      }
      queryClient.invalidateQueries({ queryKey: ['visits'] })
      queryClient.invalidateQueries({ queryKey: ['routes', 'me'] })
    },
  })

  const nextStop = useMemo(
    () => sortedStops.find((s) => !arrivedStopOrders.includes(s.order)) ?? null,
    [sortedStops, arrivedStopOrders],
  )

  const origin = useMemo(
    () => liveFix ?? tripMap?.driver ?? null,
    [liveFix, tripMap?.driver],
  )

  const destination = useMemo(() => {
    if (!nextStop || nextStop.latitude == null || nextStop.longitude == null) return null
    return { latitude: nextStop.latitude, longitude: nextStop.longitude }
  }, [nextStop])

  const handleArrived = () => {
    if (!nextStop) return
    arriveMutation.mutate({ id: nextStop.id, order: nextStop.order })
  }

  if (Platform.OS === 'web') {
    return (
      <Screen scroll>
        <View style={{ padding: spacing.lg }}>
          <Text style={{ ...typography.heading, color: colors.textPrimary }}>
            Navigation is mobile only
          </Text>
          <Text style={{ ...typography.body, color: colors.textSecondary, marginTop: spacing.sm }}>
            Open this screen on the Android build to use turn-by-turn guidance.
          </Text>
          <PrimaryButton
            label="Back to Home"
            onPress={() => router.replace('/(app)')}
            style={{ marginTop: spacing.lg }}
          />
        </View>
      </Screen>
    )
  }

  if (!active) {
    return (
      <Screen scroll>
        <View style={{ padding: spacing.lg, alignItems: 'center' }}>
          <Text style={{ ...typography.heading, color: colors.textPrimary }}>Trip not started</Text>
          <Text style={{ ...typography.body, color: colors.textSecondary, marginTop: spacing.sm, textAlign: 'center' }}>
            Start a trip from the home screen to begin navigation.
          </Text>
          <PrimaryButton
            label="Back to Home"
            onPress={() => router.replace('/(app)')}
            style={{ marginTop: spacing.lg }}
          />
        </View>
      </Screen>
    )
  }

  if (routeComplete) {
    return (
      <Screen scroll>
        <View style={{ padding: spacing.lg, alignItems: 'center', marginTop: spacing.xl }}>
          <Text style={{ fontSize: 56 }}>✅</Text>
          <Text style={{ ...typography.heading, color: colors.textPrimary, marginTop: spacing.md }}>
            Route Complete
          </Text>
          <Text style={{ ...typography.body, color: colors.textSecondary, marginTop: spacing.sm, textAlign: 'center' }}>
            All {stops.length} stops served today. Well done.
          </Text>
          <PrimaryButton
            label="End Trip"
            onPress={() => {
              stopTrip()
              router.replace('/(app)')
            }}
            style={{ marginTop: spacing.lg }}
          />
        </View>
      </Screen>
    )
  }

  if (!origin || !destination) {
    return (
      <Screen scroll>
        <View style={{ padding: spacing.lg }}>
          <Text style={{ ...typography.body, color: colors.textSecondary }}>
            Waiting for GPS and stop data…
          </Text>
        </View>
      </Screen>
    )
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ActiveNavigation
        key={`stop-${nextStop?.order ?? currentStopIndex}`}
        origin={origin}
        destination={destination}
        simulate={false}
      />

      <View
        style={{
          position: 'absolute',
          left: spacing.md,
          right: spacing.md,
          bottom: spacing.lg,
          backgroundColor: colors.card,
          borderRadius: radii.lg,
          padding: spacing.lg,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.15,
          shadowRadius: 16,
          elevation: 10,
        }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ ...typography.caption, color: colors.primary, fontWeight: '700' }}>
            STOP {Math.min(arrivedStopOrders.length + 1, stops.length)} OF {stops.length}
          </Text>
          {route?.routeName ? (
            <Text style={{ ...typography.caption, color: colors.textSecondary }}>
              {route.routeName}
            </Text>
          ) : null}
        </View>

        <Text
          style={{ ...typography.heading, color: colors.textPrimary, marginTop: spacing.xs }}
          numberOfLines={2}
        >
          {nextStop?.name ?? 'Next stop'}
        </Text>

        <Text style={{ ...typography.body, color: colors.textSecondary, marginTop: spacing.xs }}>
          {origin.latitude.toFixed(5)}, {origin.longitude.toFixed(5)}
        </Text>

        <PrimaryButton
          label={arriveMutation.isPending ? 'Saving…' : 'Arrived at Stop'}
          onPress={handleArrived}
          style={{ marginTop: spacing.md }}
        />
      </View>
    </View>
  )
}