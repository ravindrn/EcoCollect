import { colors, gradients } from './colors'
import { radii, spacing, strokes, touchTarget } from './spacing'
import { shadows } from './shadows'
import { typography } from './typography'

export { colors, gradients } from './colors'
export type { GradientPoint, ThemeColors, ThemeGradient, ThemeGradients } from './colors'
export { radii, spacing, strokes, touchTarget } from './spacing'
export type { Radii, Spacing } from './spacing'
export { elevationLevels, shadows } from './shadows'
export type { Elevation, ThemeShadows } from './shadows'
export { typography } from './typography'
export type { TypographyVariant } from './typography'

export const theme = {
  colors,
  gradients,
  spacing,
  radii,
  strokes,
  touchTarget,
  typography,
  shadows,
}

export type AppTheme = typeof theme