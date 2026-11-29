import { useEffect } from 'react'
import { Platform } from 'react-native'
import { gpsSampleIntervalMs } from '@/config/gps'
import { GpsDeniedError, enqueueFix, flushQueue, readCurrentFix, watchFixes } from '@/services/gpsQueue'
import { flushRouteAlerts } from '@/services/routeAlert'
import { useTrip } from '@/stores/trip'

export function useTripSampling() {
  const active = useTrip((state) => state.active)

  useEffect(() => {
    if (!active) return

    let lastFix: { latitude: number; longitude: number; speedKmh: number | null } | null = null
    let lastEnqueue = 0

    const remember = (fix: { latitude: number; longitude: number; speedKmh: number | null }, enqueue: boolean) => {
      lastFix = fix
      useTrip.getState().setLiveFix(fix)
      useTrip.getState().setGpsDenied(false)
      if (!enqueue) return
      const online = isOnline()
      const count = enqueueFix(fix)
      if (online) {
        void flushQueue(true).then((left) => useTrip.getState().setQueueCount(left))
      } else {
        useTrip.getState().setQueueCount(count)
      }
      lastEnqueue = Date.now()
    }

    const onFix = (fix: { latitude: number; longitude: number; speedKmh: number | null }) => {
      remember(fix, Date.now() - lastEnqueue >= gpsSampleIntervalMs)
    }

    const onError = (error: unknown) => {
      if (error instanceof GpsDeniedError) {
        useTrip.getState().setGpsDenied(true)
        useTrip.getState().stop()
        return
      }
      if (lastFix && Date.now() - lastEnqueue >= gpsSampleIntervalMs) remember(lastFix, true)
    }

    void readCurrentFix().then(onFix).catch(onError)
    const stopWatch = watchFixes(onFix, onError)
    const timer = setInterval(() => {
      if (lastFix) remember(lastFix, true)
    }, gpsSampleIntervalMs)

    const onOnline = () => {
      void flushQueue(true).then((left) => useTrip.getState().setQueueCount(left))
      void flushRouteAlerts(true)
    }

    // Web only: listen for the browser's online event
    const canUseWindowEvents =
      Platform.OS === 'web' &&
      typeof window !== 'undefined' &&
      typeof window.addEventListener === 'function'

    if (canUseWindowEvents) window.addEventListener('online', onOnline)

    return () => {
      stopWatch()
      clearInterval(timer)
      if (canUseWindowEvents) window.removeEventListener('online', onOnline)
    }
  }, [active])
}

/**
 * Best-effort online check. On native (iOS/Android), navigator.onLine
 * is not always available, so we default to `true` — flushQueue will
 * fail gracefully and the item stays in the offline queue.
 */
function isOnline(): boolean {
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return navigator.onLine
  }
  return true
}