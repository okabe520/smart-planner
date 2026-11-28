# Build or install the Android release

## Install

Download the APK from the [release](https://github.com/okabe520/smart-planner-next/releases/tag/v1.0.0). Open it on Android and grant install-from-this-source permission to the browser or file manager when prompted. Launch **Smart Planner** from the home screen. An updated Android System WebView or Chrome is recommended. There are no paid features or accounts.

Embedded assets provide the complete UI and scheduler even in airplane mode. Android and the public PWA each store a separate copy of your data. Use **Backup and import** to export a JSON snapshot and restore it on another device.

## Build

Requirements include Node.js 22.12 or newer, npm, an OpenJDK 21 distribution, Android SDK platform 35 and Build Tools 35.0.0. The Gradle wrapper retrieves the pinned build tool. Set `JAVA_HOME` and `ANDROID_HOME` and accept the corresponding SDK licenses.

```sh
npm ci
npm run android:sync
cd android
./gradlew :app:assembleRelease
```

On Windows, run `gradlew.bat :app:assembleRelease`. This produces `android/app/build/outputs/apk/release/app-release-unsigned.apk`. The application ID is `io.github.okabe520.smartplanner`. To validate a locally built APK, align it with Android `zipalign`, then sign it with `apksigner` and your own release keystore. Example after returning to the repository root:

```sh
zipalign -P 16 -f 4 android/app/build/outputs/apk/release/app-release-unsigned.apk planner-aligned.apk
apksigner sign --ks /path/to/your-keystore.p12 --ks-key-alias your-alias --out planner.apk planner-aligned.apk
apksigner verify --verbose --print-certs planner.apk
```

Android upgrades require the same application ID and signing certificate. Keep your signing key outside source control and use an increasing version code. For a self-signed test build, use a device or test profile separate from the official installation unless you own the matching signing key.

Reminders are opt-in. Android can delay them in standby or battery saver. The app uses the system document picker for JSON/ICS import and export. Current shared storage uses a stable private WebView origin and Android's installer preserves it on upgrades. Uninstalling or clearing app storage removes local data. Current backup files contain user data in readable JSON, so store them privately.
