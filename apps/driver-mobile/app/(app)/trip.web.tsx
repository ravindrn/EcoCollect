import { Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { getMyRoute } from '@/services/myRoute';
import { useTrip } from '@/stores/trip';

export default function TripScreenWeb() {
  const active = useTrip((s) => s.active);
  const currentStopIndex = useTrip((s) => s.currentStopIndex);
  const start = useTrip((s) => s.start);
  const stop = useTrip((s) => s.stop);

  const routeQuery = useQuery({ queryKey: ['routes', 'me'], queryFn: getMyRoute });
  const stops = routeQuery.data?.stops ?? [];
  const nextStop = stops[currentStopIndex] ?? null;

  return (
    <View style={{ flex: 1, padding: 24, backgroundColor: '#F5F7FA' }}>
      <Text style={{ fontSize: 24, fontWeight: '800', color: '#0F172A' }}>
        {active ? 'Trip in progress' : 'Start a trip'}
      </Text>
      <Text style={{ fontSize: 14, color: '#64748B', marginTop: 8 }}>
        Web preview. Mapbox navigation is available on the Android emulator.
      </Text>

      {routeQuery.data ? (
        <View style={{ marginTop: 24, padding: 16, backgroundColor: '#FFF', borderRadius: 12 }}>
          <Text style={{ fontSize: 12, color: '#0F766E', fontWeight: '700' }}>
            {routeQuery.data.routeName}
          </Text>
          <Text style={{ fontSize: 18, fontWeight: '700', marginTop: 8 }}>
            {nextStop?.name ?? 'No stops'}
          </Text>
          <Text style={{ fontSize: 12, color: '#64748B', marginTop: 4 }}>
            Stop {currentStopIndex + 1} of {stops.length}
          </Text>
        </View>
      ) : null}

      <View
        style={{
          marginTop: 24,
          padding: 16,
          backgroundColor: active ? '#FEE2E2' : '#0F766E',
          borderRadius: 12,
          alignItems: 'center',
        }}
      >
        <Text
          onPress={active ? stop : start}
          style={{ color: active ? '#991B1B' : '#FFF', fontWeight: '700', fontSize: 16 }}
        >
          {active ? 'End Trip' : 'Start Trip'}
        </Text>
      </View>
    </View>
  );
}