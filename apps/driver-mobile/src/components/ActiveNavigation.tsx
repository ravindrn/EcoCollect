import { useMemo } from 'react'
import { Platform } from 'react-native'
import Mapbox, { Camera, MapView } from '@rnmapbox/maps'
import Navigation, {
  NAVIGATION_MAP_VIEW_IMPL,
  NavigationViewport,
} from '@rnmapbox/navigation'
import { MAPBOX_PUBLIC_TOKEN } from '@/config/mapbox'

type LatLng = { latitude: number; longitude: number }

type Props = {
  origin: LatLng
  destination: LatLng
  simulate?: boolean
  profile?: 'driving-traffic' | 'driving' | 'walking' | 'cycling'
}

Mapbox.setAccessToken(MAPBOX_PUBLIC_TOKEN)
Navigation.setAccessToken(MAPBOX_PUBLIC_TOKEN)

export function ActiveNavigation({
  origin,
  destination,
  simulate = false,
  profile = 'driving-traffic',
}: Props) {
  const originLngLat = useMemo<[number, number]>(
    () => [origin.longitude, origin.latitude],
    [origin.latitude, origin.longitude],
  )
  const destLngLat = useMemo<[number, number]>(
    () => [destination.longitude, destination.latitude],
    [destination.latitude, destination.longitude],
  )

  // Begin navigation when this component mounts
  useMemo(() => {
    Navigation.requestRoutes({
      waypoints: [originLngLat, destLngLat],
      profile,
    })
      .then(({ main }) => {
        Navigation.startActiveGuidance(main, { simulate })
      })
      .catch((err) => {
        console.warn('[ActiveNavigation] route request failed', err)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [originLngLat[0], originLngLat[1], destLngLat[0], destLngLat[1]])

  if (Platform.OS === 'web') {
    // Should never render on web — trip.tsx guards this
    return null
  }

  return (
    <MapView
      style={{ flex: 1 }}
      mapViewImpl={NAVIGATION_MAP_VIEW_IMPL}
      logoEnabled
      attributionEnabled
    >
      <Camera
        defaultSettings={{
          centerCoordinate: originLngLat,
          zoomLevel: 15,
        }}
      />
      <NavigationViewport padding={{ top: 16, bottom: 260, left: 16, right: 16 }} />
    </MapView>
  )
}