import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { latestQueuedPoint } from '@/services/gpsQueue'
import type { DriverStop } from '@/services/myRoute'
import { roadGeometry } from '@/services/roadRoute'
import type { PickupStop } from '@/services/todayRoute'
import { useTrip } from '@/stores/trip'

type MapPoint = { latitude: number; longitude: number }

export function useDriverMap(
  stops: DriverStop[],
  vehiclePoint?: MapPoint | null,
) {
  const liveFix = useTrip((state) => state.liveFix)
  const trail = useTrip((state) => state.trail)
  const active = useTrip((state) => state.active)

  const points = useMemo(
    () =>
      stops
        .filter((stop) => stop.latitude != null && stop.longitude != null)
        .sort((left, right) => left.order - right.order)
        .map<MapPoint>((stop) => ({
          latitude: stop.latitude as number,
          longitude: stop.longitude as number,
        })),
    [stops],
  )

  const anchorKey = useMemo(
    () => points.map((p) => `${p.longitude},${p.latitude}`).join(';'),
    [points],
  )

  const roadQuery = useQuery({
    queryKey: ['road-route', anchorKey],
    enabled: points.length > 1,
    staleTime: 60 * 60 * 1000,
    queryFn: () => roadGeometry(points),
  })
  const roadPath = roadQuery.data

  const queuedRaw = latestQueuedPoint()
  const queued = useMemo(
    () => queuedRaw,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queuedRaw?.latitude, queuedRaw?.longitude],
  )

  return useMemo(() => {
    if (stops.length === 0 && !vehiclePoint) return null

    const path: MapPoint[] = points.length > 1 ? (roadPath ?? points) : []

    const pickups: PickupStop[] = stops
      .filter((stop) => stop.latitude != null && stop.longitude != null)
      .sort((left, right) => left.order - right.order)
      .map((stop) => ({
        id: stop.id,
        index: stop.order,
        latitude: stop.latitude as number,
        longitude: stop.longitude as number,
      }))

    const driver = liveFix ?? queued ?? vehiclePoint ?? path[0] ?? pickups[0]
    if (!driver) return null

    return {
      path,
      pickups,
      driver,
      trail,
      live: Boolean(active && liveFix),
      routePending: roadQuery.isPending && points.length > 1,
      routeError: roadQuery.isError,
      retryRoute: () => void roadQuery.refetch(),
    }
  }, [
    active,
    liveFix,
    points,
    queued,
    roadPath,
    roadQuery.isError,
    roadQuery.isPending,
    stops,
    trail,
    vehiclePoint,
  ])
}