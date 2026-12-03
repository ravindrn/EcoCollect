import type { ViewStyle } from 'react-native'
import { colors } from './colors'

export const elevationLevels = ['none', 'sm', 'md', 'lg'] as const

export type Elevation = (typeof elevationLevels)[number]

export type ThemeShadows = Record<Elevation, ViewStyle>

type ShadowSpec = {
  offsetY: number
  opacity: number
  radius: number
  elevation: number
}

const specs: Record<Exclude<Elevation, 'none'>, ShadowSpec> = {
  sm: { offsetY: 2, opacity: 0.08, radius: 8, elevation: 1 },
  md: { offsetY: 6, opacity: 0.1, radius: 16, elevation: 3 },
  lg: { offsetY: 12, opacity: 0.14, radius: 28, elevation: 6 },
}

function hexToRgba(hex: string, alpha: number): string {
  const value = hex.replace('#', '')
  const red = Number.parseInt(value.slice(0, 2), 16)
  const green = Number.parseInt(value.slice(2, 4), 16)
  const blue = Number.parseInt(value.slice(4, 6), 16)
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`
}

const none: ViewStyle = {
  boxShadow: '0px 0px 0px rgba(15, 23, 42, 0)',
  elevation: 0,
}

function lift(color: string, spec: ShadowSpec): ViewStyle {
  return {
    boxShadow: `0px ${spec.offsetY}px ${spec.radius}px ${hexToRgba(color, spec.opacity)}`,
    elevation: spec.elevation,
  }
}

// Single light-mode shadow set. Dark mode was removed.
export const shadows: ThemeShadows = {
  none,
  sm: lift(colors.textPrimary, specs.sm),
  md: lift(colors.textPrimary, specs.md),
  lg: lift(colors.textPrimary, specs.lg),
}