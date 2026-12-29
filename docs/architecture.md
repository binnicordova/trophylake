# Architecture

The rules here come from `mvp-spec` §9 (Tech rules). If this file and the spec disagree, the spec wins.

## Layers
```
src/app/       Expo Router routes. Thin: each one renders a src/ui/screens component.
src/ui/        Screens and components (2D UI over the 3D scene).
src/scene/     The three.js / R3F scene: meshes, the render loop and the render rules.
src/game/      Pure game logic: the seeded RNG, Today's Lake, fish generation and the reel.
src/state/     The Zustand store (game state), persisted through PlayerRepo.
src/config/    Economy numbers, remote config defaults and bundled seasons.
src/data/      The repository layer: the only code that talks to vendor SDKs, storage or the OS.
src/debug/     The debug bridge for QA and Maestro.
```
**Imports point downwards only:** app → ui → scene, game, state → config, data. `game` is the pure domain core: `scene` and `state` may import it, and it never imports them.

- `game/` and `config/` stay pure: no React and no vendor SDKs, so Jest covers them fully.
- ESLint enforces two of these rules:
  - **Route files:** `src/app/**` may not import `data`, `game`, `scene` or `react-native`.
  - **Vendor SDKs:** they may only be imported from `src/data/adapters/**` (next section).

## Repository layer (`src/data/`)
Each concern has an **interface** in `src/data/*.ts`:

`AuthRepo`, `PlayerRepo`, `SeasonRepo`, `DailyStatsRepo`, `ShareRepo`, `ConfigRepo`, `AnalyticsRepo`, `CrashRepo`, `CommerceRepo` and `UpdatesRepo`.

The rest of the app imports only these interfaces and `getRepos()` from `src/data`.

| Adapter set | Where | When |
|---|---|---|
| **Local** | `adapters/local/` | The default in Expo Go: AsyncStorage, expo-sharing and RN Share, and an Expo Go UpdatesRepo |
| **Shared** | `adapters/shared/` | Vendor-free and used by every set: `LocalConfigRepo` (bundled defaults), `LocalSeasonRepo` (validates `season_config_json`), `FakeDoorCommerce`, buffered Analytics and Crash repos |
| **Stub** | `adapters/stub/` | In memory, for Jest and Maestro (`EXPO_PUBLIC_REPOS=stub`) |
| **Firebase** | later | When a Firebase project exists. It replaces Auth, Analytics, Crash, Config and DailyStats behind the same interfaces |

**More on the repositories:**
- **Analytics and crash** log to the console and to an on-device ring buffer, which the debug viewer (`/debug`) shows. Analytics counts events against the budget of 40 per daily player per day.
- **Commerce is a fake door.** `FakeDoorCommerce` lists the Tackle Box Starter ($4.99) and the season pass, records taps, and never charges or grants anything.
- **Config:** every remote config key has a bundled default in `src/config/remoteDefaults.ts`, so the app runs offline on defaults alone.

**Enforcement.** The ESLint `no-restricted-imports` rule in `eslint.config.js` blocks these imports outside `src/data/adapters/**`:
- Firebase and RevenueCat;
- AsyncStorage, sqlite, secure-store and file-system;
- sharing, updates, store-review, notifications, tracking-transparency and view-shot.

`npm run lint:selftest` proves the rule fires (and doesn't misfire), and CI fails on any violation. To add a vendor SDK, add it to `VENDOR_SDKS` and wrap it in an adapter.

## State and economy
- **Game state lives in one Zustand store** (`src/state/gameStore.ts`), not in app-wide Context. It's persisted through `PlayerRepo` as a versioned save, and migrations go in the store.
- **Per-frame values never go in the store:** fps, camera, line tension and anything else that changes every frame. They live in refs or module-level objects (for example `src/scene/frameStats.ts`), which the UI polls.
- **Economy numbers live in `src/config/economy.ts`.** That covers sell and release rewards, the collection capacity, gear tier costs and what each rod, reel, line, lure and boat tier does. Remote overrides come from `ConfigRepo`. `src/config/progression.test.ts` pins how many minutes of typical play each upgrade takes, so a tuning change shows up as a failing test. Gear is bought with coins only, there's no energy, and nothing sold for money gives power.
- **A catch resolves in the store:** `resolveCatch(fish, 'keep' | 'release' | 'sell')` gives catch XP plus coins (Sell) or goodwill XP (Release), or adds the fish to the collection (Keep). The collection stores each fish's generated values and survives relaunch through `PlayerRepo`.
- **Randomness that must match across devices** uses the seeded RNG in `src/game/rng.ts` (mulberry32, 32-bit integer math). It never uses `Math.random`. The same UTC date gives the same lake and fish everywhere, and tests cover that.
- **Today's Lake is `src/game/todaysLake.ts`.** The UTC date seeds the lake, weather, trophy fish and a hidden hot spot. Each cast is one of the day's 5 attempts. What bites depends only on the date, the attempt number and the spot the lure lands in (3 lanes by 3 distance bands). Every player fishes with the same evened-out gear (`todaysLakeGear()`) and the lake's own size bias. The store's `todaysLake` block holds the day's attempts. A cast that's out when the app is killed still spends its attempt, and the next launch settles it as a miss. A new UTC day starts the block fresh. `SessionTracker` logs `level_start` and `level_end` per attempt, and `first_session_complete` once spec §4's checklist is done.
- **"Where did you find us?" is `src/game/session/sourceSurvey.ts` + `src/ui/survey/`.** `SourceSurveyGate` (on the lake screen) shows the sheet once ever, 1.2 s after the lake goes quiet (no cast, fight or catch card) once `first_session_complete` has fired (`source_survey_trigger`; any other value turns it off). The store saves `firstSession.surveyShownAt` when it shows and `firstSession.foundUs` on a tap. Events: `source_survey_shown`, then `source_survey_answered` plus the `found_us` user property. The answers are the spec §7 pick list only; Skip or Back logs nothing more.
- **The Tackle Box Starter fake door is `src/game/offers/starterOffer.ts` + `src/ui/offers/`.** Its 72-hour window opens when `first_session_complete` fires (spec §6). Inside the window the starter card shows under the trophy card automatically, at most once per app session (`offerSession`, reset when the app goes to the background), with the countdown chip. It's also pinned to the top of the Shop tab with the BEST VALUE ribbon, and stays there after the window. "Get it" goes through `CommerceRepo.purchase('starter_v1')`; `FakeDoorCommerce` answers `fake_door`, so the "Thanks!" sheet opens with the spec §6 copy: nothing is charged, there's no payment form and nothing is granted. The "Support us (coming soon)" card has no product behind it yet, so it opens the same sheet directly. Events: `starter_offer_viewed`, `starter_offer_tapped`, `fake_door_response`, `offer_viewed`, `offer_tapped`, plus the `offer_variant` user property. The Shop's gear rows sell gear tiers for coins only, through the store's `buyGear`.
- **Fish come from `src/game/fish/`.** `generateFish(seed, speciesId)` combines a species template (`species.ts`: a quantile size curve, a length³ weight curve, colours and body proportions) with seeded rarity, pattern, colour and body genes. It uses only basic arithmetic, so Hermes and V8 give identical fish, and golden-value tests pin that. `percentileInLake(weightLb, lakeSeed)` ranks a catch against the lake's 1000 seeded fish for the share line. Saved catches keep their generated values, so a template change never alters a player's collection; bump `FISH_GENERATOR_VERSION` when you change what a seed produces.

## 3D render rules (`src/scene/`)
| Rule | How |
|---|---|
| About 100 draw calls or fewer | One `InstancedMesh` per prop kind. The home lake is 10 calls. The HUD shows `calls` |
| Pixel ratio ≤ 2 | R3F native always renders at `PixelRatio.get()`, so `LakeCanvas` renders a smaller GL view and scales it up (`renderPolicy.canvasScale`) |
| 60 fps cap | `frameloop="never"`, with `CappedDriver` calling `advance()` at most 60 times a second. `renderPolicy.capFrame` keeps the cap's phase, so 75/90/120/144 Hz screens all get 60 fps, and resyncs after a stall instead of bursting |
| Clock in seconds | The cap maths runs in rAF milliseconds, but `advance()` gets **seconds** (with `frameloop="never"` R3F sets `clock.elapsedTime` to the value passed), so `clock` and `useFrame` `delta` are in seconds |
| No frames when inactive | `AppState` other than `active`, or a screen that isn't focused (`useIsFocused`, e.g. `/debug` on top of Home), unmounts the driver. The background costs 0 frames |
| Resume insurance | `canvas_remount_on_resume` (remote config, off by default) remounts the Canvas on resume |
| Hidden warm-up | The first frames compile every shader program (137–297 ms on the Samsung). Home's `StartupCover` (sky colour and the title) stays over them until `LakeCanvas` `onWarm` fires (8 frames in a row under 34 ms, or 2.5 s at most, `renderPolicy.warmStep`). It then fades out on the native driver, and the fps stats start from the reveal. A wall-clock timeout from mount (`COVER_MAX_MS`, 4 s, `src/ui/components/coverGate.ts`) also lifts it, so a GL view that never draws can't block Home. Only a warm-up the cover hid is reset out of the stats: a later one (a `canvas_remount_on_resume` remount) was seen and stays counted. The 30 fps floor is measured from the reveal on a production JS bundle (CEO decision, AIN-130) |
| Pause boundaries | `CappedDriver` calls `markPaused()` when it starts and stops, so the gap across a background or a pushed screen is never counted as a frame |
| No screen re-render in the loop | Home subscribes to neither the controller nor the waiting catch. The HUD, the title and the rig (`ConnectedRig`) subscribe themselves, and the HUD layers and the catch card stay mounted (hidden) and update in place |
| Look | Flat-shaded `MeshLambertMaterial`, vertex and instance colours, no textures, procedural primitives |
| Palette | 8 colours per water, in `PALETTE_ROLES` order (`src/scene/palette.ts`), so a new season is a palette swap |
| Geometry | Drawn **non-indexed** (`toNonIndexed()`). Flat shading shares no vertices, and the Android emulator's GL dropped indexed instanced draws |
| three import | Metro aliases `three` to `three/build/three.module.js` (`metro.config.js`), so there's one copy of three |

**Budget target** (Samsung SM-A266M and the emulator): aim for 60 fps, and never drop below 30 once the lake is visible. Check with the dev fps HUD or the `TL_FPS` log lines. With the debug bridge on, `TL_SLOW` lists every frame over 34 ms with the perf marks around it (`name@ms` from the frame's start), and `TL_WARMUP` reports the hidden warm-up (`frames`, `maxFrameMs`, `ms`). A dev bundle runs React in development mode, which adds 10–20 ms to the frames where the UI changes (a bite, the catch card, back to idle). Measure the floor on a production JS bundle: `npx expo start --go --no-dev --minify`. To get the log lines there, set `debug_bridge_enabled: true` in `src/config/remoteDefaults.ts` for that run only, and don't commit it. The `perf_sample` analytics event (fps_avg, fps_p5, device_tier, quality_level, once per launch) is defined in `src/data/types.ts`; the scene starts sending it with the analytics build.

## Debug bridge (`src/debug/`)
- **When it's on:** always in dev. In release builds, only when remote config `debug_bridge_enabled` is true.
- **Snapshot:** screen, coins, last catch, fps and the date key.
- **Commands:** `force_bite`, `set_date_seed`, `grant_coins`, `auto_reel` and `first_session_done` (QA: opens the starter window now, without the spec §4 checklist or its event). They arrive through the `/debug` deep link, or through `__trophyDebug` in the JS console in dev.

## Updates and releases
See `docs/release.md`: OTA first, a fingerprint runtime, and a new store build only for native changes.
