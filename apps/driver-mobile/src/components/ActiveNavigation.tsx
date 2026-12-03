
import { useEffect, useMemo, useRef, useState } from 'react'
import { Platform, Pressable, Text, View } from 'react-native'
import Mapbox, { Camera, MapView } from '@rnmapbox/maps'
import Navigation, {
  NAVIGATION_MAP_VIEW_IMPL,
  NavigationViewport,
} from '@rnmapbox/navigation'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { MAPBOX_PUBLIC_TOKEN } from '@/config/mapbox'

type LatLng = {
  latitude: number
  longitude: number
}

type Props = {
  origin: LatLng
  destination: LatLng
  simulate?: boolean
  profile?: 'driving-traffic' | 'driving' | 'walking' | 'cycling'
  onArrive?: () => void
}

type Progress = {
  maneuverInstruction?: string
  secondaryInstruction?: string
  stepDistanceRemaining?: number
  distanceRemaining?: number
  durationRemaining?: number
}

Mapbox.setAccessToken(MAPBOX_PUBLIC_TOKEN)
Navigation.setAccessToken(MAPBOX_PUBLIC_TOKEN)

export function ActiveNavigation({
  origin,
  destination,
  simulate = false,
  profile = 'driving',
  onArrive,
}: Props) {
  const insets = useSafeAreaInsets()

  const cameraRef = useRef<Camera>(null)

  // Keep the initial origin stable while GPS updates.
  // A new component instance is created for each new pickup.
  const initialOrigin = useRef<[number, number]>([
    origin.longitude,
    origin.latitude,
  ]).current

  const destinationCoordinates = useMemo<[number, number]>(
    () => [destination.longitude, destination.latitude],
    [destination.longitude, destination.latitude],
  )

  const destinationKey = destinationCoordinates.join(',')

  const routeRef = useRef<{ release: () => void } | null>(null)
  const onArriveRef = useRef(onArrive)
  const arrivalHandledRef = useRef(false)

  const [progress, setProgress] = useState<Progress | null>(null)
  const [offRoute, setOffRoute] = useState(false)
  const [roadName, setRoadName] = useState('')
  const [voiceMuted, setVoiceMuted] = useState(false)
  const [navigationReady, setNavigationReady] = useState(false)
  const [navigationError, setNavigationError] = useState('')
  const [cameraState, setCameraState] = useState('following')

  // Keep callback current without restarting navigation.
  useEffect(() => {
    onArriveRef.current = onArrive
  }, [onArrive])

  useEffect(() => {
    if (Platform.OS === 'web') return

    let cancelled = false

    const progressSubscription =
      Navigation.addRouteProgressListener((event) => {
        if (cancelled) return
        setProgress(event)
      })

    const locationSubscription =
      Navigation.addLocationListener((location) => {
        if (cancelled) return
        setRoadName(location.roadName ?? '')
      })

    const offRouteSubscription =
      Navigation.addOffRouteListener((value) => {
        if (cancelled) return
        setOffRoute(value)
      })

    const arriveSubscription =
      Navigation.addArriveListener((event) => {
        if (cancelled || !event.isFinalDestination) return

        if (arrivalHandledRef.current) return
        arrivalHandledRef.current = true

        console.log('[Navigation] Destination reached', event)

        onArriveRef.current?.()
      })

    const routeChangeSubscription =
      Navigation.addRouteChangeListener(({ route, reason }) => {
        if (cancelled) return

        console.log('[Navigation] Route changed', reason)

        const previousRoute = routeRef.current

        routeRef.current = route

        if (previousRoute && previousRoute !== route) {
          previousRoute.release()
        }

        setOffRoute(false)
      })

    const cameraSubscription =
      Navigation.addCameraStateListener((state) => {
        if (!cancelled) {
          setCameraState(state)
        }
      })

    const startNavigation = async () => {
      try {
        console.log('[Navigation] Requesting route', {
          origin: initialOrigin,
          destination: destinationCoordinates,
          profile,
          simulate,
        })

        setNavigationError('')
        setNavigationReady(false)

        Navigation.setRerouteEnabled(true)

        const { main, alternatives } =
          await Navigation.requestRoutes({
            waypoints: [
              initialOrigin,
              destinationCoordinates,
            ],
            profile,
          })

        // Release routes we won't use.
        alternatives?.forEach((alternative) => {
          alternative.release()
        })

        if (cancelled) {
          main?.release()
          return
        }

        if (!main) {
          throw new Error('Mapbox returned no route')
        }

        routeRef.current = main

        console.log('[Navigation] Route received', {
          distance: main.distance,
          duration: main.expectedTravelTime,
          geometry: main.geometry,
        })

        // The SDK automatically follows the vehicle
        // after active guidance starts.
        await Navigation.startActiveGuidance(main, {
          simulate,
        })

        if (cancelled) return

        setNavigationReady(true)

        console.log(
          '[Navigation] Active guidance started',
        )

        console.log(
          '[Navigation] Session state',
          await Navigation.getSessionState(),
        )

        console.log(
          '[Navigation] Camera state',
          await Navigation.getCameraState(),
        )
      } catch (error) {
        if (cancelled) return

        console.error(
          '[Navigation] Failed to start guidance',
          error,
        )

        setNavigationError(
          error instanceof Error
            ? error.message
            : 'Navigation could not start',
        )
      }
    }

    void startNavigation()

    return () => {
      cancelled = true

      progressSubscription.remove()
      locationSubscription.remove()
      offRouteSubscription.remove()
      arriveSubscription.remove()
      routeChangeSubscription.remove()
      cameraSubscription.remove()

      // Stop the native navigation session when
      // this destination's navigation screen is removed.
      Navigation.stopNavigation()

      // Release our retained route reference.
      routeRef.current?.release()
      routeRef.current = null
    }
  }, [destinationKey, profile, simulate])

  const recenter = () => {
    Navigation.setCameraState('following')
  }

  const showOverview = () => {
    Navigation.setCameraState('overview')
  }

  const toggleVoice = () => {
    const next = !voiceMuted

    setVoiceMuted(next)
    Navigation.setVoiceMuted(next)
  }

  const formatDistance = (meters?: number) => {
    if (meters == null || !Number.isFinite(meters)) return '--'

    if (meters >= 1000) {
      return `${(meters / 1000).toFixed(1)} km`
    }

    return `${Math.round(meters)} m`
  }

  const formatDuration = (seconds?: number) => {
    if (seconds == null || !Number.isFinite(seconds)) return '--'

    const minutes = Math.max(0, Math.ceil(seconds / 60))

    if (minutes >= 60) {
      const hours = Math.floor(minutes / 60)
      const remainingMinutes = minutes % 60

      return `${hours} hr ${remainingMinutes} min`
    }

    return `${minutes} min`
  }

  if (Platform.OS === 'web') return null

  return (
    <View style={{ flex: 1, backgroundColor: '#E5E7EB' }}>
      <MapView
        style={{ flex: 1 }}
        mapViewImpl={NAVIGATION_MAP_VIEW_IMPL}
        logoEnabled
        attributionEnabled
      >
        <Camera
          ref={cameraRef}
          defaultSettings={{
            centerCoordinate: initialOrigin,
            zoomLevel: 15,
          }}
        />

        <NavigationViewport
          padding={{
            top: insets.top + 120,
            bottom: 250,
            left: 20,
            right: 20,
          }}
        />
      </MapView>

      {/* Turn-by-turn instruction panel */}
      <View
        style={{
          position: 'absolute',
          top: insets.top + 10,
          left: 12,
          right: 12,
          backgroundColor: '#FFFFFF',
          borderRadius: 16,
          padding: 16,
          elevation: 8,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 3 },
          shadowOpacity: 0.15,
          shadowRadius: 8,
        }}
      >
        {offRoute ? (
          <Text
            style={{
              color: '#DC2626',
              fontWeight: '800',
              marginBottom: 8,
            }}
          >
            ⚠ You are off route. Recalculating...
          </Text>
        ) : null}

        {navigationError ? (
          <Text style={{ color: '#DC2626', fontWeight: '700' }}>
            {navigationError}
          </Text>
        ) : !navigationReady ? (
          <Text style={{ color: '#64748B', fontWeight: '700' }}>
            Preparing navigation...
          </Text>
        ) : (
          <>
            <Text
              style={{
                fontSize: 12,
                color: '#64748B',
                fontWeight: '700',
                marginBottom: 6,
              }}
            >
              NEXT INSTRUCTION
            </Text>

            <Text
              style={{
                fontSize: 21,
                fontWeight: '800',
                color: '#0F172A',
              }}
              numberOfLines={2}
            >
              {progress?.maneuverInstruction ?? 'Follow the route'}
            </Text>

            {progress?.secondaryInstruction ? (
              <Text
                style={{
                  color: '#64748B',
                  fontSize: 13,
                  marginTop: 4,
                }}
              >
                {progress.secondaryInstruction}
              </Text>
            ) : null}

            <Text
              style={{
                fontSize: 16,
                fontWeight: '700',
                color: '#0D9488',
                marginTop: 8,
              }}
            >
              {formatDistance(progress?.stepDistanceRemaining)}
              {' '}to next instruction
            </Text>
          </>
        )}

        {roadName ? (
          <Text
            style={{
              color: '#64748B',
              fontSize: 12,
              marginTop: 6,
            }}
            numberOfLines={1}
          >
            Current road: {roadName}
          </Text>
        ) : null}
      </View>

      {/* Camera and voice controls */}
      <View
        style={{
          position: 'absolute',
          right: 12,
          bottom: 265,
          gap: 10,
        }}
      >
        <NavigationButton
          label={voiceMuted ? '🔇' : '🔊'}
          onPress={toggleVoice}
          accessibilityLabel="Toggle voice instructions"
        />

        <NavigationButton
          label="◎"
          onPress={recenter}
          accessibilityLabel="Follow vehicle"
        />

        <NavigationButton
          label="▣"
          onPress={showOverview}
          accessibilityLabel="Show route overview"
        />
      </View>

      {/* Journey statistics */}
      <View
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          backgroundColor: '#FFFFFF',
          borderTopLeftRadius: 22,
          borderTopRightRadius: 22,
          paddingHorizontal: 18,
          paddingTop: 16,
          paddingBottom: Math.max(insets.bottom, 16),
          elevation: 12,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <Statistic
            label="Remaining distance"
            value={formatDistance(progress?.distanceRemaining)}
          />

          <Statistic
            label="Estimated time"
            value={formatDuration(progress?.durationRemaining)}
          />
        </View>

        <Text
          style={{
            fontSize: 12,
            color: '#64748B',
            marginTop: 12,
            textAlign: 'center',
          }}
        >
          {cameraState === 'following'
            ? 'Following vehicle'
            : cameraState === 'overview'
              ? 'Route overview'
              : 'Map manually controlled'}
        </Text>
      </View>
    </View>
  )
}

function NavigationButton({
  label,
  onPress,
  accessibilityLabel,
}: {
  label: string
  onPress: () => void
  accessibilityLabel: string
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={accessibilityLabel}
      style={{
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: '#FFFFFF',
        justifyContent: 'center',
        alignItems: 'center',
        elevation: 5,
        borderWidth: 1,
        borderColor: '#E2E8F0',
      }}
    >
      <Text
        style={{
          fontSize: 21,
          fontWeight: '800',
          color: '#0F172A',
        }}
      >
        {label}
      </Text>
    </Pressable>
  )
}

function Statistic({
  label,
  value,
}: {
  label: string
  value: string
}) {
  return (
    <View style={{ flex: 1 }}>
      <Text
        style={{
          fontSize: 11,
          color: '#64748B',
          fontWeight: '600',
        }}
      >
        {label}
      </Text>

      <Text
        style={{
          fontSize: 21,
          fontWeight: '800',
          color: '#0F172A',
          marginTop: 4,
        }}
      >
        {value}
      </Text>
    </View>
  )
}
