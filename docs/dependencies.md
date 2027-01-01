# Dependencies: the Expo Go audit

Trophy Lake stays **Expo Go-compatible**. Every module with native code must be on the Expo Go list: its docs.expo.dev page says **"Included in Expo Go"**, or it ships inside the Expo Go SDK 58 binary.

Add native modules only with `npx expo install <pkg>`, then add a row here. A module that isn't in Expo Go needs a development build. That's a deliberate decision recorded in the PR, and it also means a new store build (see `docs/release.md`). The exceptions today are React Native Firebase and expo-iap (below): the app loads it only outside Expo Go, so Expo Go keeps working.

## Runtime dependencies
| Package | Version | Native code? | Expo Go | Used for |
|---|---|---|---|---|
| `expo` | ~58.1.5 | yes | Included in Expo Go (the SDK itself) | Runtime |
| `expo-router` | ~58.1.2 | yes | Included in Expo Go | File-based routes and deep links (`/debug`) |
| `expo-linking` | ~58.0.18 | yes | Included in Expo Go | Deep links |
| `expo-constants` | ~58.0.16 | yes | Included in Expo Go | App config at runtime |
| `expo-status-bar` | ~58.0.6 | yes | Included in Expo Go | Status bar style |
| `expo-sharing` | ~58.0.25 | yes | Included in Expo Go | The trophy card share sheet (`ShareRepo`) |
| `expo-clipboard` | ~58.0.4 | yes | Included in Expo Go | Copy for the daily lake line (`ShareRepo.copyText`) |
| `react-native-view-shot` | 6.1.1 | yes | Included in Expo Go | Captures the trophy card frame (`ShareRepo.captureView`; capture proven in AIN-65) |
| `qrcode` | ^1.5.4 | no | n/a (JS) | The trophy card QR code: only the matrix (`create`), drawn as one `react-native-svg` path |
| `expo-updates` | ~58.0.25 | yes | Included in Expo Go (OTA is inactive there; `ExpoGoUpdatesRepo` reports `null`) | EAS Update in store builds (`UpdatesRepo`) |
| `expo-gl` | ~58.0.4 | yes | Included in Expo Go | The WebGL context for the 3D scene (PR #6) |
| `@react-native-async-storage/async-storage` | 2.2.0 | yes | Included in Expo Go | Local saves (`PlayerRepo`) |
| `react-native-svg` | 15.16.0 | yes | Included in Expo Go | The tension bar's zone patterns and the reel progress ring (design §4: colour-blind safe patterns) |
| `expo-haptics` | ~58.0.8 | yes | Included in Expo Go | Bite, hook, strain, run and landing haptics (design §4) |
| `react-native-safe-area-context` | ~5.11.1 | yes | Included in Expo Go | Safe-area insets |
| `react-native-screens` | ~4.31.0 | yes | Included in Expo Go | Native screens for Expo Router |
| `expo-build-properties` | ~58.0.12 | no (config plugin only) | n/a (applies at `prebuild`; Expo Go ignores it) | Store builds only: adds the R8 keep rule `-keep class expo.modules.gl.** { *; }`. Without it, minified release builds crash when the lake scene mounts (`GLView`'s constructor gets stripped; AIN-120) |
| `react-native-reanimated` | 4.7.1 | yes | Included in Expo Go | Not used by our code. A peer of expo-router (its drawer), so npm installs it anyway. It's pinned to the SDK 58 version (AIN-120) |
| `react-native-worklets` | 0.13.3 | yes | Included in Expo Go | Not used by our code. A peer of reanimated and expo-modules-core. Pinned to the SDK 58 version (AIN-120): unpinned, npm picked 0.15.0, which crashed release JS in Expo Go and doesn't compile in a store build |
| `@react-native-firebase/app` | 27.2.0 (pinned) | yes | **Not in Expo Go** (deliberate, founder decision 2026-12-25; AIN-75) | The Firebase core for Analytics and Crashlytics in store builds. `loadFirebase()` requires it lazily and skips it in Expo Go, which keeps the on-device log. Its config plugin needs `google-services.json` from `GOOGLE_SERVICES_JSON` (never committed; `app.config.js`) |
| `@react-native-firebase/analytics` | 27.2.0 (pinned) | yes | **Not in Expo Go** (see above) | `FirebaseAnalyticsRepo`: the spec §7 events and user properties. `firebase.json` turns off advertising-ID and SSAID collection and ad signals; `AD_ID` and the SDK's own Privacy Sandbox `ACCESS_ADSERVICES_AD_ID` / `ACCESS_ADSERVICES_ATTRIBUTION` are in `android.blockedPermissions` |
| `@react-native-firebase/crashlytics` | 27.2.0 (pinned) | yes | **Not in Expo Go** (see above) | `FirebaseCrashRepo`: handled errors and breadcrumbs. Uncaught JS errors go through React Native Firebase's own global handler |
| `expo-iap` | 6.9.0 (pinned) | yes | **Not in Expo Go** | Real one-time purchases through Google Play Billing (`ExpoIapCommerce`, v1.0.1, AIN-175). Chosen per the founder rule (expo-iap is the default; `react-native-iap` not needed). Required lazily by `loadExpoIap()` only outside Expo Go; Expo Go gets `UnavailableCommerce`, so every offer and Restore stay hidden there. Needs a new store build (new native module, new runtime fingerprint) |
| `react-native` | 0.88.2 | yes | Bundled in Expo Go SDK 58 | Runtime |
| `react` / `react-dom` | 19.3.0 | no | n/a (JS) | React. `react-dom` is pinned for expo-router's web peers |
| `three` | ^0.188.0 | no | n/a (JS) | 3D engine. Metro aliases it to `three/build/three.module.js` (PR #6) |
| `@react-three/fiber` | ^9.8.2 | no | n/a (JS; uses expo-gl through `/native`) | React renderer for three (PR #6) |
| `zustand` | ^5.1.1 | no | n/a (JS) | The game state store |

## Dev dependencies (not shipped)
`typescript`, `@types/react`, `@types/three` (PR #6), `@types/jest`, `@types/qrcode`, `@types/node`, `eslint`, `eslint-config-expo`, `jest`, `jest-expo` and `@react-native/jest-preset`.

## Not used yet (and why)
| Module | Status |
|---|---|
| Firebase (JS SDK or `@react-native-firebase/*`) | Waits for a Firebase project. `@react-native-firebase/*` isn't in Expo Go; which SDK the adapter uses is decided when the project exists |
| `react-native-purchases` (RevenueCat) | Real purchases need a development build. Real IAP waits for the founder's payments profile; `FakeDoorCommerce` stands in |
| Native video encoding (catch replay clip export) | Not in Expo Go. It waits for the first development build (spec §5) |

## Permissions
`app.json` blocks unused Android permissions: `SYSTEM_ALERT_WINDOW`, `READ_EXTERNAL_STORAGE` and `WRITE_EXTERNAL_STORAGE`. This is the lesson from Seasonly PR #12. Recheck the merged manifest (`npx expo prebuild --no-install`, then `android/app/src/main/AndroidManifest.xml`) before every store build.
