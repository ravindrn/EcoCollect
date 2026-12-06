
const appJson = require("./app.json");


module.exports = ({ config }) => ({
  ...config,
  ...appJson.expo,

  plugins: [
    ...(appJson.expo.plugins ?? []).filter(
      (plugin) =>
        plugin !== "expo-font" &&
        !(Array.isArray(plugin) && plugin[0] === "@rnmapbox/maps")
    ),

    "expo-font",

    [
      "@rnmapbox/maps",
      {
        RNMapboxMapsVersion: "11.33.0",
      },
    ],
  ],

  android: {
    ...config.android,
    ...appJson.expo.android,
    googleServicesFile:
      process.env.GOOGLE_SERVICES_JSON ??
      appJson.expo.android.googleServicesFile,
  },
});

