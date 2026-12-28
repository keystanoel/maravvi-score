# Maravvi Score for Android

Opens https://score.maravvi.com full screen, using the phone's Chrome (a Trusted Web Activity). Website updates show in the app
straight away; a new app version is only needed when something in this folder changes.

- Goal alerts arrive as the app's own notifications (the person turns them on in **Alerts**, as on the website).
- Long-press the icon for Table, Stats and Alerts.
- Shared https://score.maravvi.com links open in the app.
- App ID `com.maravvi.score` (can never change once it is on Google Play). Android 7 and later.

## The link between site and app

The site names the app's signing key at `https://score.maravvi.com/.well-known/assetlinks.json` (`src/server.js`). Without a match
the app still works, but shows an address bar on top. Google Play signs the app again with its own key: copy that key's SHA-256
fingerprint from Play Console → App integrity → App signing, and set it as `ANDROID_CERT_SHA256` on Railway.

## Build

Needs Java 17+ and the Android SDK (platform 36), or just open this folder in Android Studio.

1. Put `score-upload.jks` and `keystore.properties` in this folder. They are not in git. **Keep a safe copy.**
2. For an update, raise `versionCode` by 1 in `app/build.gradle`.
3. `./gradlew assembleRelease bundleRelease`

- `app/build/outputs/apk/release/app-release.apk`: install on a phone
- `app/build/outputs/bundle/release/app-release.aab`: upload to Google Play
