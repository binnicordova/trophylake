# Dependencies: the Expo Go audit

Trophy Lake stays **Expo Go-compatible**. Every module with native code must be on the Expo Go list: its docs.expo.dev page says **"Included in Expo Go"**, or it ships inside the Expo Go SDK 58 binary.

Add native modules only with `npx expo install <pkg>`, then add a row here. A module that isn't in Expo Go needs a development build. That's a deliberate decision recorded in the PR, and it also means a new store build (see `docs/release.md`).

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
| `react-native` | 0.88.2 | yes | Bundled in Expo Go SDK 58 | Runtime |
| `react` / `react-dom` | 19.3.0 | no | n/a (JS) | React. `react-dom` is pinned for expo-router's web peers |
| `three` | ^0.188.0 | no | n/a (JS) | 3D engine. Metro aliases it to `three/build/three.module.js` (PR #6) |
| `@react-three/fiber` | ^9.8.2 | no | n/a (JS; uses expo-gl through `/native`) | React renderer for three (PR #6) |
| `zustand` | ^5.1.1 | no | n/a (JS) | The game state store |

## Dev dependencies (not shipped)
`typescript`, `@types/react`, `@types/three` (PR #6), `@types/jest`, `@types/node`, `eslint`, `eslint-config-expo`, `jest`, `jest-expo` and `@react-native/jest-preset`.

## Not used yet (and why)
| Module | Status |
|---|---|
| `react-native-view-shot` | Included in Expo Go. Comes with the trophy card PR (capture proven in AIN-65) |
| Firebase (JS SDK or `@react-native-firebase/*`) | Waits for a Firebase project. `@react-native-firebase/*` isn't in Expo Go; which SDK the adapter uses is decided when the project exists |
| `react-native-purchases` (RevenueCat) | Real purchases need a development build. Real IAP waits for the founder's payments profile; `FakeDoorCommerce` stands in |
| Native video encoding (catch replay clip export) | Not in Expo Go. It waits for the first development build (spec §5) |

## Permissions
`app.json` blocks unused Android permissions: `SYSTEM_ALERT_WINDOW`, `READ_EXTERNAL_STORAGE` and `WRITE_EXTERNAL_STORAGE`. This is the lesson from Seasonly PR #12. Recheck the merged manifest (`npx expo prebuild --no-install`, then `android/app/src/main/AndroidManifest.xml`) before every store build.
