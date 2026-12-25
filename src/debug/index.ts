import { getRepos } from '../data';
import { useGameStore } from '../state';
import { createDebugBridge } from './bridge';

/** On in dev builds; in release builds only when remote config `debug_bridge_enabled` is true. */
export const debugBridge = createDebugBridge({
  store: useGameStore,
  enabled: () => __DEV__ || getRepos().config.get('debug_bridge_enabled'),
});

if (__DEV__) {
  // Reachable from the JS debugger console: __trophyDebug.snapshot()
  (globalThis as { __trophyDebug?: typeof debugBridge }).__trophyDebug = debugBridge;
}

export { createDebugBridge, parseDebugCommand } from './bridge';
export type { DebugBridge, DebugCommand, DebugResult, DebugSnapshot } from './bridge';
