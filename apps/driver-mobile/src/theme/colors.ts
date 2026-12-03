export type ThemeColors = {
  primary: string
  primarySoft: string
  secondary: string
  background: string
  card: string
  textPrimary: string
  textSecondary: string
  success: string
  warning: string
  danger: string
  gradientStart: string
  gradientEnd: string
  onPrimary: string
  onSecondary: string
  onSuccess: string
  onWarning: string
  onDanger: string
  border: string
  focus: string
}

const ink = '#0F172A'
const paper = '#FFFFFF'

// Single light theme, matched to the citizen app palette.
export const colors: ThemeColors = {
  primary: '#0F766E',
  primarySoft: '#CCFBF1',
  secondary: '#0EA5E9',
  background: '#F5F7FA',
  card: paper,
  textPrimary: ink,
  textSecondary: '#475569',
  success: '#15803D',
  warning: '#B45309',
  danger: '#B91C1C',
  gradientStart: '#0F766E',
  gradientEnd: '#0EA5E9',
  onPrimary: paper,
  onSecondary: paper,
  onSuccess: paper,
  onWarning: paper,
  onDanger: paper,
  border: '#E2E8F0',
  focus: '#0EA5E9',
}

export type GradientPoint = { x: number; y: number }

export type ThemeGradient = {
  colors: [string, string]
  start: GradientPoint
  end: GradientPoint
}

export type ThemeGradients = {
  brand: ThemeGradient
  vertical: ThemeGradient
  horizontal: ThemeGradient
}

const brandPair: [string, string] = [colors.gradientStart, colors.gradientEnd]

export const gradients: ThemeGradients = {
  brand: { colors: brandPair, start: { x: 0, y: 0 }, end: { x: 1, y: 1 } },
  vertical: { colors: brandPair, start: { x: 0.5, y: 0 }, end: { x: 0.5, y: 1 } },
  horizontal: { colors: brandPair, start: { x: 0, y: 0.5 }, end: { x: 1, y: 0.5 } },
}