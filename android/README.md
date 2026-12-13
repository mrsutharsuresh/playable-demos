# Playable Arcade for Android

This is the Android app project for the five existing Playables. It keeps every game’s submitted title and presents them in one offline game shelf. It includes an original fruit-and-play logo, matching launcher icon and Android splash screen, individual cover art for all five games, search and genre filters, a random game picker, and a resume tile driven by local game progress.

## Project details

- Application label: **Playable Arcade**
- Package ID: `com.sutharlabs.playables` (replace with the developer’s permanent Play Console ID before first upload; package IDs cannot be renamed after publication)
- Minimum Android: API 23
- Target/compile Android: API 36, required for new Google Play apps and updates from August 31, 2026
- Web runtime: Android `WebView` with AndroidX `WebViewAssetLoader`; all pages and art are bundled locally
- Permissions: none requested

The Android app removes the YouTube Playables SDK script from its private asset copies. YouTube’s SDK remains in the source game builds used for YouTube. No remote services, analytics, ads, or purchases are included in the Android build.

## Prepare and build

1. Install Android Studio with Android SDK Platform 36 and JDK 17.
2. Install Gradle 8.13, open a terminal in this `android/` directory, and run `gradle wrapper --gradle-version 8.13` once to create the standard wrapper files.
3. Open this `android/` project in Android Studio and allow Gradle sync. The project uses Android Gradle Plugin 8.13.2 and Gradle 8.13.
4. Before the first Play Console upload, replace `com.sutharlabs.playables` in both the app Gradle file and Java package declaration with the permanent application ID you control.
5. Build a signed Android App Bundle (`.aab`) from Android Studio’s **Build > Generate Signed Bundle / APK** flow. Create and securely retain the release key; do not commit it here.
6. Finish the Play Console app listing, content rating, data safety declaration, testing track review, and developer verification before publishing.

To refresh bundled assets after editing the HTML games, run `./sync-assets.ps1` from this directory. It copies only each game’s runtime files, removes the YouTube SDK include from the Android copies, and fails if a game bundle unexpectedly references an external URL.

## Security and privacy

The activity enables JavaScript because the bundled games need it. It disables file and content access, mixed content, pop-up windows, and zoom, serves assets through `WebViewAssetLoader`, and only permits navigation to the app’s bundled HTTPS asset origin. The app has no `INTERNET` permission. Game progress and last-played selection use the WebView’s app-private local storage.

## Current build status

Project source and offline asset bundles are prepared. This workspace currently has no JDK, Gradle, Android SDK, or connected Android device, so an APK/AAB build and device verification still need to be done in an Android build environment. The app is not signed for distribution.

