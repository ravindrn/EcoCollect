import { View, Pressable, Text, useWindowDimensions } from 'react-native'
import { Redirect, Stack } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { NavContext } from '@/components/nav/NavContext'
import { SideNav, useSidebarMode } from '@/components/nav/SideNav'
import { useAppTheme } from '@/hooks/useAppTheme'
import { useTripSampling } from '@/hooks/useTripSampling'
import { useSession } from '@/stores/session'



const WIDE = 840

export default function SignedInLayout() {
  const ready = useSession((state) => state.ready)
  const token = useSession((state) => state.token)
  const theme = useAppTheme()
  const sidebar = useSidebarMode()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const wide = width >= WIDE
  useTripSampling()

  if (!ready) {
    return <View style={{ flex: 1, backgroundColor: theme.colors.background }} />
  }

  if (!token) {
    return <Redirect href="/login" />
  }

  return (
    <NavContext.Provider value={{ open: sidebar.open, toggle: sidebar.toggle }}>
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: theme.colors.background }}>
        <SideNav open={sidebar.open} onToggle={sidebar.toggle} />
        <View style={{ flex: 1 }}>
          <Stack screenOptions={{ headerShown: false, animation: 'fade' }} />
        </View>

        {/* Floating hamburger for phones — only when the drawer is closed. */}
        {!wide && !sidebar.open ? (
          <Pressable
            onPress={sidebar.toggle}
            accessibilityLabel="Open menu"
            style={{
              position: 'absolute',
              top: insets.top + 8,
              left: 12,
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: theme.colors.card,
              borderWidth: 1,
              borderColor: theme.colors.border,
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 50,
              elevation: 6,
            }}
          >
            <Text style={{ fontSize: 20, color: theme.colors.textPrimary }}>☰</Text>
          </Pressable>
        ) : null}
      </View>
    </NavContext.Provider>
  )
}