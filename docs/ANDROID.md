# TripSync Android Application Guide

This document covers the architecture, native capabilities, environment setup, and APK/AAB build instructions for the **TripSync Android** app (`app.tripsync.mobile`) on branch `feature/tripsync-android`.

---

## 1. Architecture & Compatibility Report

TripSync uses a **Capacitor Hybrid Architecture** (`@capacitor/android` + `@capacitor/core`) paired with the production Next.js App Router backend:

- **Why not `output: 'export'`?**
  - TripSync relies on Next.js middleware (`src/middleware.ts`) for Supabase SSR cookie session refreshes, `/auth/callback` for OAuth code exchange, and 9 server-side `/api/*` route handlers (`api/chat`, `api/notifications`, `api/places/nearby`, `api/places/photo`, `api/syncy/*`, `api/trips/lookup`, `api/youtube/search`) that hold server-only secrets (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GOOGLE_PLACES_API_KEY`).
  - Keeping the Next.js backend on HTTPS (`https://tripsync-479.netlify.app`) preserves all server features and keeps all secret keys off the Android APK.
- **Bundled Native Shell (`capacitor-www/`):**
  - Includes `index.html` and `offline.html` (`errorPath`) for instant offline fallback and retry UX when the device launches without internet connectivity.
- **Feature Compatibility Matrix:**
  - **Auth, Trips, Itinerary, Expenses, Chat, Vault, Notifications, Syncy AI, Explore Nearby, Watch Party (YouTube):** Fully preserved and enhanced with native Android bridges.
  - **Find My Group & SOS (`/map`):** Upgraded from browser-only `navigator.geolocation` to `@capacitor/geolocation` (`src/lib/native/location.ts`) + `@capacitor/haptics` on SOS alerts.
  - **Receipt & Document Uploads (`/expenses`, `/vault`):** Upgraded with `@capacitor/camera` (`src/lib/native/camera.ts`) to capture photos directly from the Android camera or gallery.
  - **Screen Sharing (`/watch-party`):** `navigator.mediaDevices.getDisplayMedia` is not supported in Android WebView; YouTube synchronized Watch Party playback and chat remain fully functional.

---

## 2. Native Android Capabilities Implemented

- **App Lifecycle & Hardware Back Button** (`src/components/native/android-runtime.tsx`):
  - Closes open modals/dialogs on Back press, navigates router history, and prompts `"Press back again to exit TripSync"` on root tabs.
  - Emits `tripsync:app-resumed` when returning from background.
- **Deep Links & Android App Links** (`android/app/src/main/AndroidManifest.xml`):
  - Custom scheme: `tripsync://...`
  - Verified HTTPS App Links: `https://tripsync-479.netlify.app/...`
- **Status Bar, Edge-to-Edge & Safe Areas** (`MainActivity.java`, `src/app/layout.tsx`, `src/app/globals.css`):
  - `EdgeToEdge.enable(this)` enabled in `MainActivity.java`.
  - Dynamic StatusBar dark/light styling synced with `next-themes`.
  - `viewportFit: 'cover'` + `.pt-safe` / `.pb-safe` utilities.
- **Offline & Network Detection** (`@capacitor/network` + `src/lib/native/offline-drafts.ts`):
  - Live offline banner with retry button and `tripsync:network-reconnected` event.
- **Push Notifications** (`@capacitor/push-notifications`):
  - Notification permission prompt, FCM registration, and tap-to-navigate deep routing.
- **Haptics, Native Share & Clipboard** (`src/lib/native/haptics.ts`, `src/lib/native/share.ts`).

---

## 3. Environment Configuration

1. **Production (default):**
   - `capacitor.config.ts` defaults to `https://tripsync-479.netlify.app`.
2. **Local Android Emulator Development:**
   - Set `CAPACITOR_SERVER_URL=http://10.0.2.2:3000` and `CAPACITOR_DEBUG=true` before syncing:
     ```bash
     CAPACITOR_SERVER_URL=http://10.0.2.2:3000 CAPACITOR_DEBUG=true npx cap sync android
     ```
3. **Firebase Cloud Messaging (Optional for Push Notifications):**
   - Download `google-services.json` from your Firebase Console for package `app.tripsync.mobile` and place it at `android/app/google-services.json` (already ignored/uncommitted if containing project keys; `android/app/build.gradle` applies `com.google.gms.google-services` automatically when present).

---

## 4. Build, APK & Google Play AAB Instructions

### Prerequisites
- **JDK 17** (or Android Studio's bundled JetBrains Runtime)
- **Android Studio** (Hedgehog or newer) with **Android SDK Platform 35+** and **Build-Tools**

### Sync & Open in Android Studio
```bash
npm install
npm run cap:sync
npm run cap:open
```

### Generate Debug APK
```bash
cd android
./gradlew assembleDebug
```
Output: `android/app/build/outputs/apk/debug/app-debug.apk`

### Generate Release APK
```bash
cd android
./gradlew assembleRelease
```
Output: `android/app/build/outputs/apk/release/app-release-unsigned.apk`

### Generate Signed AAB for Google Play Store
1. Create a release keystore (keep it outside git!):
   ```bash
   keytool -genkey -v -keystore tripsync-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias tripsync
   ```
2. In Android Studio: **Build > Generate Signed Bundle / APK > Android App Bundle**, select `tripsync-release.jks`, or configure signing in `~/.gradle/gradle.properties` and run:
   ```bash
   cd android
   ./gradlew bundleRelease
   ```
   Output: `android/app/build/outputs/bundle/release/app-release.aab`

---

## 5. Known Limitations & Remaining Work

- **Local Gradle Verification:** This development environment did not have JDK 17 or the Android SDK (`ANDROID_HOME`) installed, so `./gradlew assembleDebug` / `./gradlew bundleRelease` must be executed in Android Studio or a CI runner with Android SDK installed.
- **FCM Push Notifications:** Requires adding your project's `android/app/google-services.json` and sending FCM messages from your notification backend.
- **WebView Screen Share:** `getDisplayMedia` is unavailable inside Android WebView; Watch Party video sync and chat remain supported.
