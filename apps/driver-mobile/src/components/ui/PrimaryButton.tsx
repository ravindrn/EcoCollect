import { Text, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native'
import { useAppTheme } from '@/hooks/useAppTheme'
import { PressableScale } from './PressableScale'

type Props = {
  label: string
  onPress: () => void
  disabled?: boolean
  tone?: 'primary' | 'danger'
  style?: StyleProp<ViewStyle>
}

export function PrimaryButton({ label, onPress, disabled, tone = 'primary', style }: Props) {
  const theme = useAppTheme()
  const { width } = useWindowDimensions()
  const compact = width < 360
  const background = tone === 'danger' ? theme.colors.danger : theme.colors.primary
  const ink = tone === 'danger' ? theme.colors.onDanger : theme.colors.onPrimary

  return (
    <PressableScale
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[
        {
          minHeight: 56,
          borderRadius: theme.radii.md,
          backgroundColor: background,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: compact ? theme.spacing.md : theme.spacing.lg,
          paddingVertical: theme.spacing.sm,
        },
        theme.shadows.sm,
        style,
      ]}
    >
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
        style={{ color: ink, ...theme.typography.button, textAlign: 'center' }}
      >
        {label}
      </Text>
    </PressableScale>
  )
}