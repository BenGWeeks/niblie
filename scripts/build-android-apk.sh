#!/usr/bin/env bash
# Generate an unsigned distribution package in a fresh checkout.
set -euo pipefail
cd "$(dirname "$0")/../apps/mobile"
if [[ -e android ]]; then
  echo "Use a clean checkout to avoid overwriting a local native project." >&2
  exit 1
fi

export EXPO_NO_DOTENV=1 EXPO_NO_TELEMETRY=1 CI=1 NODE_ENV=production
unset NIBLIE_LOCAL_DEVELOPMENT GOOGLE_SERVICES_JSON EXPO_PUBLIC_API_URL
tools="${ANDROID_HOME:?Set ANDROID_HOME}/build-tools/37.0.0"
bunx --no-install expo prebuild --platform android --no-install

# Expo's generated template signs release builds with its debug keystore.
# Distribution signing is a separate, offline step.
printf '\nandroid.buildTypes.release.signingConfig = null\n' >>android/app/build.gradle
cd android
./gradlew --no-daemon --max-workers=2 :app:assembleRelease \
  -PreactNativeArchitectures=arm64-v8a,x86_64 \
  -Dorg.gradle.jvmargs="-Xmx4096m -XX:MaxMetaspaceSize=1024m"

apk=app/build/outputs/apk/release/app-release-unsigned.apk
test -s "$apk"
"$tools/zipalign" -c -P 16 4 "$apk"
"$tools/aapt" dump badging "$apk" >app/build/niblie-package.txt
grep -F "package: name='org.niblie.app'" app/build/niblie-package.txt
grep -F 'native-code:' app/build/niblie-package.txt | grep -F 'arm64-v8a'
if grep -q '^application-debuggable' app/build/niblie-package.txt; then
  echo "Refusing a debuggable release." >&2
  exit 1
fi
node -e '
  const config = JSON.parse(require("node:child_process").execFileSync(
    "unzip", ["-p", process.argv[1], "assets/app.config"], {encoding: "utf8"}
  ))
  if (config.extra?.allowInsecureServer !== false || config.android?.package !== "org.niblie.app") {
    throw new Error("Unexpected release configuration")
  }
' "$apk"
sha256sum "$apk"
