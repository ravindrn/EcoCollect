import { useMemo } from 'react'
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from 'react-native'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { Screen } from '@/components/ui/Screen'
import { Skeleton } from '@/components/ui/Skeleton'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { PrimaryButton } from '@/components/ui/PrimaryButton'
import { useAppTheme } from '@/hooks/useAppTheme'
import { getMyRoute, type DriverStop } from '@/services/myRoute'
import { getMyVisits, markStopArrived, unmarkStopArrived } from '@/services/visits'
import { useTrip } from '@/stores/trip'

const EMPTY_STOPS: DriverStop[] = []

type ArriveVars = { id: string; order: number }
type UndoVars = { id: string; order: number }

export default function PickupsScreen() {
  const theme = useAppTheme()
  const router = useRouter()
  const queryClient = useQueryClient()

  const routeQuery = useQuery({ queryKey: ['routes', 'me'], queryFn: getMyRoute })
  const visitsQuery = useQuery({ queryKey: ['visits'], queryFn: getMyVisits })

  const stops = routeQuery.data?.stops ?? EMPTY_STOPS

  const active = useTrip((s) => s.active)
  const markArrived = useTrip((s) => s.markArrived)
  const undoArrived = useTrip((s) => s.undoArrived)
  const clearArrivals = useTrip((s) => s.clearArrivals)
  const arrivedStopOrders = useTrip((s) => s.arrivedStopOrders)

  const sortedStops = useMemo(
    () => [...stops].sort((a, b) => a.order - b.order),
    [stops],
  )

  const visitedStopIds = visitsQuery.data?.visitedStopIds
  const visitedSet = useMemo(
    () => new Set(visitedStopIds ?? []),
    [visitedStopIds],
  )

  const nextUnarrived = useMemo(
    () =>
      sortedStops.find(
        (s) => !arrivedStopOrders.includes(s.order) && !visitedSet.has(s.id),
      ) ?? null,
    [sortedStops, arrivedStopOrders, visitedSet],
  )

  const currentStop = active ? nextUnarrived : null

  const refreshAfterServerChange = () => {
    queryClient.invalidateQueries({ queryKey: ['visits'] })
    queryClient.invalidateQueries({ queryKey: ['routes', 'me'] })
  }

  const arriveMutation = useMutation({
    mutationFn: (vars: ArriveVars) => {
      if (!useTrip.getState().active) {
        throw new Error('TRIP_NOT_STARTED')
      }
      return markStopArrived(vars.id)
    },
    onSuccess: (_data, vars) => {
      const latestStops =
        queryClient.getQueryData<{ stops: DriverStop[] }>(['routes', 'me'])?.stops ?? stops
      if (latestStops.length === 0) {
        if (__DEV__) console.warn('[pickups] no stops in cache, skipping markArrived')
        return
      }
      markArrived(vars.id, vars.order, latestStops.length)
      refreshAfterServerChange()
    },
    onError: (error) => {
      if (error instanceof Error && error.message === 'TRIP_NOT_STARTED') {
        Alert.alert('Start your trip first', 'Go to Home and tap "Start Trip".')
        return
      }
      console.error('[pickups] arrive error', error)
      Alert.alert('Could not save arrival', String(error))
    },
  })

  const undoMutation = useMutation({
    mutationFn: (vars: UndoVars) => unmarkStopArrived(vars.id),
    onSuccess: (_data, vars) => {
      const latestStops =
        queryClient.getQueryData<{ stops: DriverStop[] }>(['routes', 'me'])?.stops ?? stops
      if (latestStops.length > 0) {
        undoArrived(vars.id, vars.order, latestStops.length)
      }
      refreshAfterServerChange()
    },
    onError: (error) => {
      console.error('[pickups] undo error', error)
      Alert.alert('Could not undo arrival', String(error))
    },
  })

  const undoAllMutation = useMutation({
    mutationFn: async () => {
      const ids = useTrip.getState().arrivedStopIds
      await Promise.allSettled(ids.map((id) => unmarkStopArrived(id)))
    },
    onSettled: () => {
      clearArrivals()
      refreshAfterServerChange()
    },
  })

  const completedCount = useMemo(
    () =>
      sortedStops.filter(
        (s) => visitedSet.has(s.id) || arrivedStopOrders.includes(s.order),
      ).length,
    [sortedStops, visitedSet, arrivedStopOrders],
  )

  const handleUndoAll = () => {
    Alert.alert(
      'Undo all arrivals?',
      `This will clear ${arrivedStopOrders.length} marked stop${
        arrivedStopOrders.length === 1 ? '' : 's'
      }.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Undo all',
          style: 'destructive',
          onPress: () => undoAllMutation.mutate(),
        },
      ],
    )
  }

  return (
    <Screen>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: theme.spacing.lg,
          flexWrap: 'wrap',
          rowGap: theme.spacing.sm,
        }}
      >
        <View style={{ flexShrink: 1, minWidth: 0 }}>
          <Text style={{ ...theme.typography.heading, color: theme.colors.textPrimary }}>
            Pickups
          </Text>
          <Text
            style={{ ...theme.typography.caption, color: theme.colors.textSecondary, marginTop: 2 }}
            numberOfLines={1}
          >
            {routeQuery.data?.routeName ?? 'Today’s route'} · {completedCount}/{stops.length} done
          </Text>
        </View>
        <Pressable
          onPress={() => router.back()}
          style={{
            paddingHorizontal: theme.spacing.md,
            paddingVertical: theme.spacing.sm,
            backgroundColor: theme.colors.primarySoft,
            borderRadius: theme.radii.pill,
          }}
        >
          <Text style={{ color: theme.colors.primary, fontWeight: '700' }}>Back</Text>
        </Pressable>
      </View>

      {!active ? (
        <View
          style={{
            backgroundColor: theme.colors.primarySoft,
            borderRadius: theme.radii.md,
            padding: theme.spacing.md,
            marginBottom: theme.spacing.md,
          }}
        >
          <Text style={{ color: theme.colors.primary, fontWeight: '700' }}>
            Start your trip to mark pickups
          </Text>
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.textSecondary,
              marginTop: 4,
            }}
          >
            Go to Home and tap “Start Trip” first.
          </Text>
          <Pressable
            onPress={() => router.back()}
            style={{
              marginTop: theme.spacing.sm,
              alignSelf: 'flex-start',
              paddingHorizontal: theme.spacing.md,
              paddingVertical: theme.spacing.sm,
              backgroundColor: theme.colors.primary,
              borderRadius: theme.radii.pill,
            }}
          >
            <Text style={{ color: '#FFF', fontWeight: '700' }}>Back to Home</Text>
          </Pressable>
        </View>
      ) : null}

      {__DEV__ && arrivedStopOrders.length > 0 ? (
        <Pressable
          onPress={handleUndoAll}
          disabled={undoAllMutation.isPending}
          style={{
            alignSelf: 'flex-start',
            paddingHorizontal: 12,
            paddingVertical: 6,
            backgroundColor: '#FEF3C7',
            borderRadius: 8,
            marginBottom: 12,
            opacity: undoAllMutation.isPending ? 0.6 : 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
          }}
        >
          {undoAllMutation.isPending ? (
            <ActivityIndicator size="small" color="#92400E" />
          ) : null}
          <Text style={{ color: '#92400E', fontWeight: '700', fontSize: 12 }}>
            DEV: Undo all arrivals ({arrivedStopOrders.length})
          </Text>
        </Pressable>
      ) : null}

      {routeQuery.isPending || visitsQuery.isPending ? (
        <Skeleton label="Loading pickups…" lines={4} />
      ) : null}

      {routeQuery.isError ? (
        <ErrorState error={routeQuery.error} onRetry={() => void routeQuery.refetch()} />
      ) : null}

      {routeQuery.isSuccess && stops.length === 0 ? (
        <EmptyState title="No pickups today" body="Your route has no stops scheduled for today." />
      ) : null}

      {sortedStops.map((stop) => {
        const visited = visitedSet.has(stop.id) || arrivedStopOrders.includes(stop.order)
        const isCurrent = !visited && active && currentStop?.order === stop.order
        const isNext = !visited && nextUnarrived?.order === stop.order
        return (
          <StopRow
            key={stop.id}
            stop={stop}
            visited={visited}
            isCurrent={isCurrent}
            isNext={isNext}
            tripActive={active}
            onArrive={
              isCurrent
                ? () => arriveMutation.mutate({ id: stop.id, order: stop.order })
                : undefined
            }
            onUndo={
              visited
                ? () => undoMutation.mutate({ id: stop.id, order: stop.order })
                : undefined
            }
            arriving={arriveMutation.isPending && arriveMutation.variables?.id === stop.id}
            undoing={undoMutation.isPending && undoMutation.variables?.id === stop.id}
          />
        )
      })}
    </Screen>
  )
}

function StopRow({
  stop,
  visited,
  isCurrent,
  isNext,
  tripActive,
  onArrive,
  onUndo,
  arriving,
  undoing,
}: {
  stop: DriverStop
  visited: boolean
  isCurrent: boolean
  isNext: boolean
  tripActive: boolean
  onArrive?: () => void
  onUndo?: () => void
  arriving: boolean
  undoing: boolean
}) {
  const theme = useAppTheme()
  return (
    <View
      style={{
        backgroundColor: theme.colors.card,
        borderRadius: theme.radii.md,
        borderWidth: 1,
        borderColor: isCurrent ? theme.colors.primary : theme.colors.border,
        padding: theme.spacing.md,
        marginBottom: theme.spacing.sm,
        opacity: !visited && !isCurrent && !(isNext && !tripActive) ? 0.55 : 1,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: 16,
            backgroundColor: visited
              ? theme.colors.success
              : isCurrent
                ? theme.colors.primary
                : theme.colors.primarySoft,
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 13 }}>
            {visited ? '✓' : stop.order}
          </Text>
        </View>

        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            style={{ ...theme.typography.bodyStrong, color: theme.colors.textPrimary }}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {stop.name}
          </Text>
          <Text
            style={{ ...theme.typography.caption, color: theme.colors.textSecondary, marginTop: 2 }}
            numberOfLines={1}
          >
            {stop.latitude != null && stop.longitude != null
              ? `${stop.latitude.toFixed(4)}, ${stop.longitude.toFixed(4)}`
              : 'No coordinates'}
          </Text>
        </View>

        <View style={{ flexShrink: 0, minWidth: 0, maxWidth: 120 }}>
          {visited ? (
            <Pressable
              onPress={onUndo}
              disabled={undoing}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: theme.colors.border,
                opacity: undoing ? 0.6 : 1,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {undoing ? <ActivityIndicator size="small" /> : null}
              <Text style={{ color: theme.colors.textSecondary, fontWeight: '700', fontSize: 12 }}>
                Undo
              </Text>
            </Pressable>
          ) : isCurrent ? (
            <PrimaryButton label={arriving ? 'Saving…' : 'Arrived'} onPress={onArrive!} />
          ) : isNext && !tripActive ? (
            <Text
              style={{ color: theme.colors.primary, fontWeight: '700', fontSize: 13 }}
              numberOfLines={1}
            >
              🔒 Start trip
            </Text>
          ) : (
            <Text
              style={{ color: theme.colors.textSecondary, fontWeight: '700', fontSize: 13 }}
              numberOfLines={1}
            >
              Upcoming
            </Text>
          )}
        </View>
      </View>
    </View>
  )
}