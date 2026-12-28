# Maravvi Score for Android

A native app (Kotlin, Jetpack Compose) with its own screens. It gets its data from the API at https://score.maravvi.com and does not
use Chrome or any other browser. The last data seen stays readable without a connection. App ID `com.maravvi.score` (can never change
once it is on Google Play). Android 8 and later.

New scores, players and news appear by themselves. A new screen or design on the website needs a new app version.

- `com/maravvi/score/`: the screens. `Push.kt` receives goal alerts through Google Play services, and checks every 15 minutes on
  phones without them.
- `com/maravvi/core/`: network, navigation and design parts. Both apps hold the same copy, so change both together.
- Shared https://score.maravvi.com links open in the app, because the site names the signing key at `/.well-known/assetlinks.json`
  (`src/server.js`). Google Play signs the app again with its own key: copy that key's SHA-256 from Play Console → App integrity →
  App signing, and set it as `ANDROID_CERT_SHA256` on Railway.

## Build

Needs Java 17+ and the Android SDK (platform 36), or just open this folder in Android Studio.

1. Put `score-upload.jks` and `keystore.properties` in this folder. They are not in git. **Keep a safe copy.**
2. For an update, raise `versionCode` by 1 in `app/build.gradle`.
3. `./gradlew assembleRelease bundleRelease`

- `app/build/outputs/apk/release/app-release.apk`: install on a phone
- `app/build/outputs/bundle/release/app-release.aab`: upload to Google Play

To use a test server, add `-Pserver=http://10.0.2.2:3000` (the computer, seen from an Android emulator).
