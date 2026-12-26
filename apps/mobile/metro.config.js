const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");

const config = getDefaultConfig(__dirname);
// Building the app file on Windows needs this switch (scripts/apk.js), which also hides the shared packages from Metro.
if (process.env.EXPO_NO_METRO_WORKSPACE_ROOT) {
  const root = path.resolve(__dirname, "../..");
  config.watchFolders = [path.join(root, "packages"), path.join(root, "node_modules")];
  config.resolver.nodeModulesPaths = [path.join(__dirname, "node_modules"), path.join(root, "node_modules")];
}

module.exports = withNativeWind(config, { input: "./global.css" });
