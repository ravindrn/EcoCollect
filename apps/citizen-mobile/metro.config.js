
const { getDefaultConfig } = require("expo/metro-config");
const { withNativewind } = require("nativewind/metro");

const config = getDefaultConfig(__dirname);

config.resolver.platforms = [
  ...config.resolver.platforms,
  "web",
];

module.exports = withNativewind(config, {
  globalClassNamePolyfill: true,
});



