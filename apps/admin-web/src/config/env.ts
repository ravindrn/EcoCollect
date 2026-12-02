const apiBaseUrl = import.meta.env.VITE_API_BASE_URL;
const mapboxAccessToken = import.meta.env.VITE_MAPBOX_ACCESS_TOKEN;

if (!apiBaseUrl) {
  throw new Error('VITE_API_BASE_URL is missing.');
}

if (!mapboxAccessToken) {
  throw new Error('VITE_MAPBOX_ACCESS_TOKEN is missing.');
}

export const env = {
  apiBaseUrl,
  mapboxAccessToken,
};