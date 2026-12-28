import type { ConfigContext, ExpoConfig } from "expo/config";

// The release workflow sets these from the git tag; app.json holds everything else.
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  version: process.env.APP_VERSION ?? config.version,
  android: { ...config.android, versionCode: Number(process.env.APP_VERSION_CODE ?? 1) },
});
