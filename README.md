# Trophy Lake

A cozy skill-fishing game in low-poly 3D, built for US players on Android.

- **Every fish is unique:** each one is a procedurally generated, measured specimen.
- **Today's Lake:** everyone fishes the same lake each day, seeded from the UTC date.
- **Trophy cards:** catches become brag-ready cards to share.

There are no ads. Gear is earned with coins, and the game is fully playable offline.

It's built with Expo SDK 58, React Native 0.88, TypeScript (strict) and Expo Router. The 3D uses three.js 0.188 with `@react-three/fiber` (`/native`) and expo-gl. Everything runs in **Expo Go**, so you don't need a development build.

## Run it in Expo Go
1. Install **Expo Go** (SDK 58) on an Android phone or emulator.
2. Install and start:
   ```sh
   npm ci
   npx expo start --go          # set NODE_USE_ENV_PROXY=1 first if you're behind a proxy
   ```
3. Open the app:
   - **Phone:** scan the QR code with Expo Go.
   - **USB device or emulator:** run `adb reverse tcp:8081 tcp:8081`, then open `exp://127.0.0.1:8081`.

In dev, the home screen shows an **fps HUD**. Every 10 seconds the app also logs a `TL_FPS` line (the last 30 s average, 1% low and minimum) to Metro or logcat.

The **Debug** link opens the debug bridge viewer (`/debug`), which shows the game state, the analytics and crash buffers, and QA commands.

**Useful variants:**
- `EXPO_PUBLIC_REPOS=stub npx expo start --go` runs on in-memory repos (for Maestro and demos).
- Deep-link debug commands look like `exp://127.0.0.1:8081/--/debug?cmd=grant_coins&amount=500`. The other commands are `force_bite`, `set_date_seed&date=YYYYMMDD` (or `date=today`), `auto_reel` (a bot holds the reel) and `auto_hook` (a bot hooks every bite at once). The Maestro flows use the bots; `&on=0` turns one off. The debug screen's Close goes back to the lake: after a deep link `/debug` can be the only screen, so Android Back there would leave Expo Go.
- Maestro flows (`.maestro/`) run on the real Android phone over USB (`--device <serial>`), not an emulator. They open `exp://127.0.0.1:8081` by default. With Metro on another port, pass `-e HOST=127.0.0.1:<port>` and run `adb -s <serial> reverse tcp:<port> tcp:<port>`. A reverse is dropped whenever the adb server restarts, and Expo Go then shows "Something went wrong", so add it again before each run. Remove it when you're done (`adb -s <serial> reverse --remove tcp:<port>`). `subflows/open-lake.yaml` also gets past Expo Go's one-time developer-menu intro on a fresh install. Every flow starts by waiting for our own testIDs, so it never taps outside Expo Go.

**Android Back on the lake:** Back on the catch result card keeps the card up and shows a hint. During a cast, bite or fight Back does nothing, so a catch or a Today's Lake attempt isn't lost. On the idle dock Back moves the app to the background, which is the usual Android root-screen behaviour. `.maestro/back-on-card.yaml` covers this, including the saved card being offered again after a relaunch. It's Android only and needs local repos, not `stub`.

`expo start` keeps `tsconfig.json` as committed. Typed routes are off (no `experiments.typedRoutes`), so the CLI strips `.expo/types/**/*.ts` and `expo-env.d.ts` from `include`, and the committed list already leaves them out. If you turn typed routes on, commit the two entries the CLI adds back.

## Scripts
| Script | What it does |
|---|---|
| `npm start` / `npm run android` | Start Metro (and open Android) |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm run lint` | ESLint (`expo lint`), including the vendor-SDK import rule |
| `npm run lint:selftest` | Proves the vendor rule fires outside `src/data/adapters/**` and only there |
| `npm test` | Jest (`jest-expo`) |
| `npm run doctor` | `npx expo-doctor` |

CI (`.github/workflows/ci.yml`, the required `ci` check) runs all of them on every PR.

## Docs
- [`CONTRIBUTING.md`](CONTRIBUTING.md): how to open and merge PRs.
- [`docs/architecture.md`](docs/architecture.md): the layers, the repository layer, the store and the 3D render rules.
- [`docs/dependencies.md`](docs/dependencies.md): the Expo Go audit of every native module.
- [`docs/release.md`](docs/release.md): EAS builds, OTA updates and when each one is needed.
- [Privacy policy](https://binnicordova.github.io/trophylake/privacy/), served by GitHub Pages from `docs/`.
