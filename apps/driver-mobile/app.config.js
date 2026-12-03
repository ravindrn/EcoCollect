
const { expo } = require('./app.json');

module.exports = {
  ...expo,

  plugins: expo.plugins.map((plugin) => {
    // Mapbox native SDK download token
    if (
  Array.isArray(plugin) &&
  plugin[0] === '@rnmapbox/maps'
) {
  return [
    plugin[0],
    {
      ...plugin[1],
      RNMapboxMapsDownloadToken: undefined,
    },
  ];
}
    // Mapbox public access token
    if (
      Array.isArray(plugin) &&
      plugin[0] === '@rnmapbox/navigation'
    ) {
      return [
        plugin[0],
        {
          ...plugin[1],
          mapboxPublicToken:
            process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN,
        },
      ];
    }

    return plugin;
  }),
};
