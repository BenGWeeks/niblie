import type { ConfigContext, ExpoConfig } from "expo/config";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "Niblie",
  slug: "niblie",
  android: {
    ...config.android,
    ...(process.env.GOOGLE_SERVICES_JSON
      ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON }
      : {}),
  },
  extra: {
    ...config.extra,
    allowInsecureServer: process.env.NIBLIE_LOCAL_DEVELOPMENT === "true",
  },
  plugins: [
    ...(config.plugins ?? []).filter(
      (plugin) =>
        (typeof plugin === "string" ? plugin : plugin[0]) !==
        "expo-build-properties",
    ),
    [
      "expo-build-properties",
      {
        android: {
          usesCleartextTraffic: process.env.NIBLIE_LOCAL_DEVELOPMENT === "true",
        },
      },
    ],
    [
      "expo-image-picker",
      {
        photosPermission:
          "Choose animal photos for your private Niblie reference library.",
        microphonePermission: false,
        cameraPermission: false,
      },
    ],
    "expo-video",
    "expo-background-task",
    "expo-notifications",
  ],
});
