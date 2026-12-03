import { useEffect } from 'react'
import { Platform } from 'react-native'
import { gpsSampleIntervalMs } from '@/config/gps'
import {
  GpsDeniedError,
  enqueueFix,
  flushQueue,
  readCurrentFix,
  watchFixes,
} from '@/services/gpsQueue'
import { flushRouteAlerts } from '@/services/routeAlert'
import { useTrip } from '@/stores/trip'

type Fix = { latitude: number; longitude: number; speedKmh: number | null }

export function useTripSampling() {
  const active = useTrip((state) => state.active)

  useEffect(() => {
    if (!active) return

    let lastFix: Fix | null = null
    let lastEnqueue = 0

    const remember = (fix: Fix, enqueue: boolean) => {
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

    const onFix = (fix: Fix) => {
      remember(fix, Date.now() - lastEnqueue >= gpsSampleIntervalMs)
    }

    const onError = (error: unknown) => {
      if (error instanceof GpsDeniedError) {
        // Do NOT stop the trip. GPS may be briefly unavailable (cold start,
        // emulator, indoor, permission propagation). The Trip screen shows a
        // banner based on `gpsDenied`; the rest of the flow (marking stops,
        // navigation UI) stays usable.
        useTrip.getState().setGpsDenied(true)
        return
      }
      if (lastFix && Date.now() - lastEnqueue >= gpsSampleIntervalMs) {
        remember(lastFix, true)
      }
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

function isOnline(): boolean {
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return navigator.onLine
  }
  return true
}