import { getRepos } from '../data';
import { useGameStore } from '../state';
import { createDebugBridge } from './bridge';

/**
 * QA APK only: `EXPO_PUBLIC_QA_BRIDGE=1` at build time (docs/release.md, "QA APK"). Expo inlines
 * the value when it bundles, so a store build made without it has `false` here and no way to turn
 * it on. It lets `.maestro/release-rc.yaml` drive the release build like a dev build (AIN-154).
 */
export const QA_BRIDGE_BUILD = process.env.EXPO_PUBLIC_QA_BRIDGE === '1';

/** On in dev builds and the QA APK; in store builds only when remote config `debug_bridge_enabled` is true. */
export const debugBridge = createDebugBridge({
  store: useGameStore,
  enabled: () => __DEV__ || QA_BRIDGE_BUILD || getRepos().config.get('debug_bridge_enabled'),
});

if (__DEV__) {
  // Reachable from the JS debugger console: __trophyDebug.snapshot()
  (globalThis as { __trophyDebug?: typeof debugBridge }).__trophyDebug = debugBridge;
}

export { createDebugBridge, parseDebugCommand } from './bridge';
export type { DebugBridge, DebugCommand, DebugResult, DebugSnapshot } from './bridge';
