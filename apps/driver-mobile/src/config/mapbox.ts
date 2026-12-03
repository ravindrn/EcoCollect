
import Mapbox from '@rnmapbox/maps';
import Navigation from '@rnmapbox/navigation';

const accessToken =
  process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN;

if (!accessToken) {
  throw new Error(
    'EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN is missing. Check your .env file.'
  );
}

export const MAPBOX_PUBLIC_TOKEN = accessToken;

Mapbox.setAccessToken(accessToken);
Navigation.setAccessToken(accessToken);
