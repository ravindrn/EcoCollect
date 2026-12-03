import { create } from 'zustand'
import { engineOff, engineOn, type EngineInterval } from '@/services/engineLog'
import type { MapPoint } from '@/services/todayRoute'

type TripState = {
  active: boolean
  intervals: EngineInterval[]
  queueCount: number
  gpsDenied: boolean
  liveFix: MapPoint | null
  trail: MapPoint[]
  currentStopIndex: number
  arrivedStopIds: string[]
  arrivedStopOrders: number[]
  routeComplete: boolean
  start: () => void
  stop: () => void
  turnEngineOn: () => void
  turnEngineOff: () => void
  setQueueCount: (count: number) => void
  setGpsDenied: (denied: boolean) => void
  setLiveFix: (fix: MapPoint) => void
  markArrived: (stopId: string, stopOrder: number, totalStops: number) => void
  undoArrived: (stopId: string, stopOrder: number, totalStops: number) => void
  clearArrivals: () => void
  reset: () => void
}

const POINT_EPSILON = 0.00001

function samePoint(left: MapPoint | null | undefined, right: MapPoint) {
  if (!left) return false
  return (
    Math.abs(left.latitude - right.latitude) < POINT_EPSILON &&
    Math.abs(left.longitude - right.longitude) < POINT_EPSILON
  )
}

export const useTrip = create<TripState>((set, get) => ({
  active: false,
  intervals: [],
  queueCount: 0,
  gpsDenied: false,
  liveFix: null,
  trail: [],
  currentStopIndex: 0,
  arrivedStopIds: [],
  arrivedStopOrders: [],
  routeComplete: false,

  start: () =>
    set((state) => {
      if (state.active) return state
      return {
        active: true,
        gpsDenied: false,
        liveFix: null,
        trail: [],
        currentStopIndex: 0,
        arrivedStopIds: [],
        arrivedStopOrders: [],
        routeComplete: false,
      }
    }),

  stop: () => set({ active: false }),

  turnEngineOn: () =>
    set((state) => ({ intervals: engineOn(state.intervals, Date.now()) })),

  turnEngineOff: () =>
    set((state) => ({ intervals: engineOff(state.intervals, Date.now()) })),

  setQueueCount: (queueCount) => {
    if (get().queueCount === queueCount) return
    set({ queueCount })
  },

  setGpsDenied: (gpsDenied) => {
    if (get().gpsDenied === gpsDenied) return
    set({ gpsDenied })
  },

  setLiveFix: (fix) =>
    set((state) => {
      const point: MapPoint = { latitude: fix.latitude, longitude: fix.longitude }
      if (samePoint(state.liveFix, point)) return state
      const last = state.trail[state.trail.length - 1]
      const trail = samePoint(last, point)
        ? state.trail
        : [...state.trail, point].slice(-80)
      return { liveFix: point, trail }
    }),

  markArrived: (stopId, stopOrder, totalStops) =>
    set((state) => {
      if (!state.active) return state
      if (state.arrivedStopOrders.includes(stopOrder)) return state
      if (state.routeComplete) return state
      if (totalStops <= 0) return state

      const arrivedOrders = [...state.arrivedStopOrders, stopOrder].sort((a, b) => a - b)
      const arrivedIds = state.arrivedStopIds.includes(stopId)
        ? state.arrivedStopIds
        : [...state.arrivedStopIds, stopId]
      const complete = arrivedOrders.length >= totalStops

      return {
        arrivedStopIds: arrivedIds,
        arrivedStopOrders: arrivedOrders,
        currentStopIndex: complete ? state.currentStopIndex : arrivedOrders.length,
        routeComplete: complete,
      }
    }),

  undoArrived: (stopId, stopOrder) =>
    set((state) => {
      if (!state.arrivedStopOrders.includes(stopOrder)) return state
      const arrivedOrders = state.arrivedStopOrders.filter((o) => o !== stopOrder)
      const arrivedIds = state.arrivedStopIds.filter((id) => id !== stopId)
      return {
        arrivedStopIds: arrivedIds,
        arrivedStopOrders: arrivedOrders,
        currentStopIndex: arrivedOrders.length,
        routeComplete: false,
      }
    }),

  clearArrivals: () =>
    set({
      arrivedStopIds: [],
      arrivedStopOrders: [],
      currentStopIndex: 0,
      routeComplete: false,
    }),

  reset: () =>
    set({
      active: false,
      intervals: [],
      queueCount: 0,
      gpsDenied: false,
      liveFix: null,
      trail: [],
      currentStopIndex: 0,
      arrivedStopIds: [],
      arrivedStopOrders: [],
      routeComplete: false,
    }),
}))

if (__DEV__ && typeof window !== 'undefined') {
  ;(window as any).__useTrip = useTrip
}