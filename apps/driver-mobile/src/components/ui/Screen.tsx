import type { ReactNode } from 'react'
import { ScrollView, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAppTheme } from '@/hooks/useAppTheme'

type Props = {
  children: ReactNode
  scroll?: boolean
}

// Keeps content readable on tablets — anything wider than ~640pt gets
// centered with gutters instead of stretching edge-to-edge.
const CONTENT_MAX_WIDTH = 640

export function Screen({ children, scroll = true }: Props) {
  const theme = useAppTheme()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const bottom = insets.bottom + theme.spacing.xxl
  const compact = width < 360
  const horizontal = compact ? theme.spacing.md : theme.spacing.screen

  const containerStyle = {
    width: '100%' as const,
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center' as const,
    paddingHorizontal: horizontal,
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      {scroll ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            { paddingBottom: bottom },
            containerStyle,
          ]}
        >
          {children}
        </ScrollView>
      ) : (
        <View
          style={{
            flex: 1,
            paddingBottom: bottom,
            ...containerStyle,
          }}
        >
          {children}
        </View>
      )}
    </View>
  )
}