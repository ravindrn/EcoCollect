import { ScrollView, Text, View } from 'react-native'
import { Card } from '@/components/ui/Card'
import { Screen } from '@/components/ui/Screen'
import { useAppTheme } from '@/hooks/useAppTheme'
import { fixtureActivityLog, saveActivityLog, segmentMinutes } from '@/services/activity'
import { engineOnMs, intervalsFromTrackerPower } from '@/services/engineLog'
import { getMyProfile } from '@/services/profile'
import { fixtureShift } from '@/services/shiftStats'
import { trackerPowerForEmail } from '@/services/todayRoute'
import { useTrip } from '@/stores/trip'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Pressable } from 'react-native'

export default function StatsScreen() {
  const theme = useAppTheme()
  const intervals = useTrip((s) => s.intervals)
  const turnEngineOn = useTrip((s) => s.turnEngineOn)
  const turnEngineOff = useTrip((s) => s.turnEngineOff)

  const profileQuery = useQuery({ queryKey: ['users', 'me'], queryFn: getMyProfile })
  const profile = profileQuery.data

  const trackerIntervals = intervalsFromTrackerPower(
    profile ? trackerPowerForEmail(profile.email) : [],
  )
  const activity = fixtureActivityLog()
  const shift = fixtureShift()

  useEffect(() => {
    saveActivityLog(fixtureActivityLog())
  }, [])

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
        {/* Header */}
        <View style={{ marginBottom: theme.spacing.lg }}>
          <Text style={{ ...theme.typography.heading, color: theme.colors.textPrimary }}>
            Stats
          </Text>
          <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary, marginTop: 2 }}>
            Shift, engine and activity summary
          </Text>
        </View>

        {/* Shift card */}
        <Card>
          <Text style={{ ...theme.typography.heading, color: theme.colors.textPrimary }}>
            Shift Summary
          </Text>
          <View style={{ flexDirection: 'row', gap: theme.spacing.sm, marginTop: theme.spacing.md }}>
            <Stat label="Distance" value={`${shift.distanceKm.toFixed(1)} km`} />
            <Stat label="Speed" value={`${shift.currentSpeedKmh} km/h`} />
            <Stat label="Fuel" value={`${shift.fuelLiters.toFixed(1)} L`} />
          </View>
          {shift.samples.some((s) => s.overspeed) ? (
            <View
              style={{
                marginTop: theme.spacing.md,
                backgroundColor: theme.colors.warning,
                borderRadius: theme.radii.sm,
                padding: theme.spacing.md,
              }}
            >
              <Text style={{ color: theme.colors.onWarning, fontWeight: '700' }}>
                ⚠ Overspeed detected
              </Text>
              {shift.samples
                .filter((s) => s.overspeed)
                .map((sample, i) => (
                  <Text
                    key={i}
                    style={{ color: theme.colors.onWarning, marginTop: 4, fontSize: 13 }}
                  >
                    {sample.speedKmh} km/h at {sample.latitude.toFixed(4)},{' '}
                    {sample.longitude.toFixed(4)}
                  </Text>
                ))}
            </View>
          ) : null}
        </Card>

        {/* Engine log */}
        <Card>
          <Text style={{ ...theme.typography.heading, color: theme.colors.textPrimary }}>
            Engine Log
          </Text>
          <View style={{ flexDirection: 'row', gap: theme.spacing.sm, marginTop: theme.spacing.md }}>
            <View style={{ flex: 1 }}>
              <SmallButton label="ON" onPress={turnEngineOn} />
            </View>
            <View style={{ flex: 1 }}>
              <SmallButton label="OFF" onPress={turnEngineOff} />
            </View>
          </View>

          {intervals.length === 0 ? (
            <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary, marginTop: theme.spacing.md }}>
              No engine intervals yet
            </Text>
          ) : (
            intervals.map((interval) => (
              <View
                key={`driver-${interval.startedAt}`}
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  marginTop: theme.spacing.sm,
                  paddingVertical: theme.spacing.xs,
                  borderBottomWidth: 1,
                  borderBottomColor: theme.colors.border,
                }}
              >
                <Text style={{ ...theme.typography.body, color: theme.colors.textPrimary }}>
                  {clock(interval.startedAt)} –{' '}
                  {interval.endedAt === null ? 'open' : clock(interval.endedAt)}
                </Text>
                <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary }}>
                  {interval.endedAt === null
                    ? 'running'
                    : `${Math.round(((interval.endedAt - interval.startedAt) / 60000))} min`}
                </Text>
              </View>
            ))
          )}

          <Text style={{ ...theme.typography.bodyStrong, color: theme.colors.textPrimary, marginTop: theme.spacing.md }}>
            Total driver: {engineOnMs(intervals)} min
          </Text>

          {trackerIntervals.length > 0 ? (
            <>
              <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary, marginTop: theme.spacing.lg }}>
                From tracker power:
              </Text>
              {trackerIntervals.map((interval) => (
                <Text
                  key={`tracker-${interval.startedAt}`}
                  style={{ ...theme.typography.body, color: theme.colors.textPrimary, marginTop: theme.spacing.sm }}
                >
                  {clock(interval.startedAt)} –{' '}
                  {interval.endedAt === null ? 'open' : clock(interval.endedAt)}
                </Text>
              ))}
              <Text style={{ ...theme.typography.bodyStrong, color: theme.colors.textPrimary, marginTop: theme.spacing.md }}>
                Total tracker: {engineOnMs(trackerIntervals)} min
              </Text>
            </>
          ) : null}
        </Card>

        {/* Activity log */}
        <Card>
          <Text style={{ ...theme.typography.heading, color: theme.colors.textPrimary }}>
            Activity
          </Text>
          {activity.length === 0 ? (
            <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary, marginTop: theme.spacing.md }}>
              No activity recorded
            </Text>
          ) : (
            activity.map((segment) => {
              const isIdle = segment.kind === 'IDLE'
              const label =
                segment.kind === 'MOVING'
                  ? 'Moving'
                  : isIdle
                    ? 'Idle'
                    : 'Short stop'
              return (
                <View
                  key={segment.id}
                  style={{
                    marginTop: theme.spacing.sm,
                    paddingVertical: theme.spacing.sm,
                    paddingHorizontal: isIdle ? theme.spacing.md : 0,
                    borderRadius: theme.radii.sm,
                    backgroundColor: isIdle ? theme.colors.warning : 'transparent',
                  }}
                >
                  <Text
                    style={{
                      ...theme.typography.body,
                      color: isIdle ? theme.colors.onWarning : theme.colors.textPrimary,
                    }}
                  >
                    {label} · {Math.round((segment.endedAt - segment.startedAt) / 60000)} min
                  </Text>
                </View>
              )
            })
          )}
          <Text style={{ ...theme.typography.bodyStrong, color: theme.colors.textPrimary, marginTop: theme.spacing.md }}>
            Total: {segmentMinutes(activity)} min
          </Text>
        </Card>
      </ScrollView>
    </Screen>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  const theme = useAppTheme()
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.colors.primarySoft,
        borderRadius: theme.radii.md,
        padding: theme.spacing.md,
        alignItems: 'center',
      }}
    >
      <Text style={{ ...theme.typography.caption, color: theme.colors.primary }}>{label}</Text>
      <Text style={{ ...theme.typography.bodyStrong, color: theme.colors.textPrimary, marginTop: 2 }}>
        {value}
      </Text>
    </View>
  )
}

function SmallButton({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useAppTheme()
  return (
    <Pressable
      onPress={onPress}
      style={{
        backgroundColor: theme.colors.primary,
        borderRadius: theme.radii.md,
        paddingVertical: theme.spacing.sm,
        alignItems: 'center',
      }}
    >
      <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 14 }}>
        {label}
      </Text>
    </Pressable>
  )
}

function clock(ms: number) {
  return new Date(ms).toISOString().slice(11, 16)
}