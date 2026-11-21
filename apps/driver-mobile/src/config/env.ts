import Constants from 'expo-constants'
import { Platform } from 'react-native'

type Extra = { apiBaseUrl?: string }

const extra = (Constants.expoConfig?.extra ?? {}) as Extra
const configured = extra.apiBaseUrl

if (!configured) {
  throw new Error('apiBaseUrl is missing from app.json extra')
}

// A phone cannot reach the computer through "localhost". Expo already knows
// the computer's address because that is where the bundle is loaded from.
function apiBaseUrlForThisDevice(value: string): string {
  if (Platform.OS === 'web') return value
  const hostUri = Constants.expoConfig?.hostUri ?? Constants.expoGoConfig?.debuggerHost
  const packagerHost = hostUri?.split(':')[0]
  if (!packagerHost || packagerHost === 'localhost' || packagerHost === '127.0.0.1') return value
  return value.replace('://localhost', `://${packagerHost}`).replace('://127.0.0.1', `://${packagerHost}`)
}

export const env = { apiBaseUrl: apiBaseUrlForThisDevice(configured) }
