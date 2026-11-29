import Constants from 'expo-constants';
import { Platform } from 'react-native';

type Extra = {
  apiBaseUrl?: string;
  apiBaseUrlWeb?: string;
};

const extra = (Constants.expoConfig?.extra ?? {}) as Extra;

function pickBaseUrl(): string | undefined {
  // Web: browser runs on same machine as backend → use localhost
  if (Platform.OS === 'web' && extra.apiBaseUrlWeb) {
    return extra.apiBaseUrlWeb;
  }
  // Native (iOS/Android): phone is on LAN → use the PC's IP
  return extra.apiBaseUrl;
}

const apiBaseUrl = pickBaseUrl();

if (!apiBaseUrl) {
  throw new Error('apiBaseUrl is missing from app.json extra');
}

// Temporary debug — check DevTools Console to verify
if (Platform.OS === 'web') {
  console.log('[env] Platform.OS =', Platform.OS);
  console.log('[env] extra.apiBaseUrlWeb =', extra.apiBaseUrlWeb);
  console.log('[env] extra.apiBaseUrl =', extra.apiBaseUrl);
  console.log('[env] picked =', apiBaseUrl);
}

export const env = { apiBaseUrl };