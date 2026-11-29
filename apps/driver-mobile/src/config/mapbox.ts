import Mapbox from "@rnmapbox/maps";
import Navigation from "@rnmapbox/navigation";

// Replace with your public token
export const MAPBOX_PUBLIC_TOKEN = "pk.YOUR_PUBLIC_TOKEN";

Mapbox.setAccessToken(MAPBOX_PUBLIC_TOKEN);
Navigation.setAccessToken(MAPBOX_PUBLIC_TOKEN);