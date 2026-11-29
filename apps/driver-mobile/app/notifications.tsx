import { Pressable, ScrollView, Text, View } from 'react-native'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { Screen } from '@/components/ui/Screen'
import { Skeleton } from '@/components/ui/Skeleton'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { useAppTheme } from '@/hooks/useAppTheme'
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
} from '@/services/notifications'

export default function NotificationsScreen() {
  const theme = useAppTheme()
  const router = useRouter()
  const queryClient = useQueryClient()

  const query = useQuery({
    queryKey: ['notifications'],
    queryFn: () => getNotifications(),
    refetchInterval: 15000,
  })

  const markOne = useMutation({
    mutationFn: markNotificationRead,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  })

  const markAll = useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  })

  const items = query.data?.notifications ?? []
  const unread = query.data?.unreadCount ?? 0

  return (
    <Screen>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: theme.spacing.lg,
        }}
      >
        <View>
          <Text style={{ ...theme.typography.heading, color: theme.colors.textPrimary }}>
            Notifications
          </Text>
          <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary, marginTop: 2 }}>
            {unread > 0 ? `${unread} unread` : 'All caught up'}
          </Text>
        </View>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: theme.colors.primary, fontWeight: '700' }}>Close</Text>
        </Pressable>
      </View>

      {unread > 0 ? (
        <Pressable
          onPress={() => markAll.mutate()}
          style={{
            backgroundColor: theme.colors.primarySoft,
            padding: theme.spacing.md,
            borderRadius: theme.radii.md,
            marginBottom: theme.spacing.md,
            alignItems: 'center',
          }}
        >
          <Text style={{ color: theme.colors.primary, fontWeight: '700' }}>
            Mark all as read
          </Text>
        </Pressable>
      ) : null}

      <ScrollView showsVerticalScrollIndicator={false}>
        {query.isPending ? <Skeleton label="Loading notifications…" lines={3} /> : null}

        {query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : null}

        {query.isSuccess && items.length === 0 ? (
          <EmptyState title="No notifications yet" body="You'll see updates here when there's something important." />
        ) : null}

        {items.map((item) => (
          <NotificationCard
            key={item.id}
            item={item}
            onPress={() => {
              if (!item.readAt) markOne.mutate(item.id)
            }}
          />
        ))}
      </ScrollView>
    </Screen>
  )
}

function NotificationCard({ item, onPress }: { item: NotificationItem; onPress: () => void }) {
  const theme = useAppTheme()
  const isUnread = !item.readAt
  return (
    <Pressable
      onPress={onPress}
      style={{
        backgroundColor: isUnread ? theme.colors.primarySoft : theme.colors.card,
        borderWidth: 1,
        borderColor: isUnread ? theme.colors.primary : theme.colors.border,
        borderRadius: theme.radii.md,
        padding: theme.spacing.md,
        marginBottom: theme.spacing.sm,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ ...theme.typography.bodyStrong, color: theme.colors.textPrimary, flex: 1 }}>
          {item.title}
        </Text>
        {isUnread ? (
          <View
            style={{
              width: 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: theme.colors.primary,
              marginLeft: theme.spacing.sm,
            }}
          />
        ) : null}
      </View>
      <Text style={{ ...theme.typography.body, color: theme.colors.textSecondary, marginTop: 4 }}>
        {item.body}
      </Text>
      <Text style={{ ...theme.typography.caption, color: theme.colors.textMuted ?? theme.colors.textSecondary, marginTop: theme.spacing.sm }}>
        {new Date(item.createdAt).toLocaleString()}
      </Text>
    </Pressable>
  )
}