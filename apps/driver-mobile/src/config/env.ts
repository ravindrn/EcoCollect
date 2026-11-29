import Constants from 'expo-constants';
import { Platform } from 'react-native';

type Extra = {
  apiBaseUrl?: string;
  apiBaseUrlWeb?: string;
  apiBaseUrlAndroid?: string;
};

const extra = (Constants.expoConfig?.extra ?? {}) as Extra;

function pickBaseUrl(): string | undefined {
  if (Platform.OS === 'web' && extra.apiBaseUrlWeb) return extra.apiBaseUrlWeb;
  if (Platform.OS === 'android' && extra.apiBaseUrlAndroid) return extra.apiBaseUrlAndroid;
  return extra.apiBaseUrl;
}

const apiBaseUrl = pickBaseUrl();

if (!apiBaseUrl) {
  throw new Error('apiBaseUrl is missing from app.json extra');
}

export const env = { apiBaseUrl };