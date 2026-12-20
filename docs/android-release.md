# Android releases

The public Android package is `org.niblie.app`. Give each new published APK a
higher `expo.android.versionCode` in `apps/mobile/app.json`. Keep the package
name and release certificate stable so Android can install an update in place.

## Build

The **Android APK** workflow builds mobile changes on GitHub Actions. It can
also run manually from the Actions tab once it is on the default branch.
Use the artifact from the reviewed commit. The workflow has read-only repository
access and produces an **unsigned** APK. The download for phone users is the
signed asset under [Releases](https://github.com/BenGWeeks/niblie/releases).

To reproduce the build in a clean checkout, install Node 24, Bun 1.4.1,
JDK 21 and the Android SDK components specified in the workflow. Set
`ANDROID_HOME` and run the following from the repository root.

```sh
(cd apps/mobile && bun install --frozen-lockfile)
bash scripts/build-android-apk.sh
```

The script requires a fresh native project. It excludes local environment files
and development server settings, then checks the package name, CPU architecture,
alignment and release configuration.

## Sign and publish

Download the `niblie-android-unsigned` artifact from a successful run. Verify
its SHA-256 digest against the build log. Keep the signing key and its encrypted
backup outside the repository and the build runner. Run these commands with
the Android build tools on your path. Set `KEYSTORE` to the protected keystore
path. Enter the password only at the signing prompt.

```sh
apksigner sign --ks "$KEYSTORE" --ks-key-alias niblie --out Niblie.apk app-release-unsigned.apk
apksigner verify --verbose --print-certs Niblie.apk
zipalign -c -P 16 4 Niblie.apk
sha256sum Niblie.apk > Niblie.apk.sha256
```

Compare the signing certificate to the previous release, install the signed
APK on a test device and check the first-run server prompt. Publish the APK
and checksum on a GitHub release tagged at the exact build commit. Verify
the downloaded asset against the local checksum before sharing the link.
