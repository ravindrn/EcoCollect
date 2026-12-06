const { expo } = require('./app.json');

module.exports = {
  ...expo,

  extra: {
    ...(expo.extra ?? {}),
    eas: {
      ...(expo.extra?.eas ?? {}),
      projectId: 'c10c3e22-f673-4d8f-9be0-c2ec0c576944',
    },
  },

  plugins: expo.plugins.map((plugin) => {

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