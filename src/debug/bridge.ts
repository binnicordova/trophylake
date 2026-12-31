// Debug bridge for QA and Maestro (spec §9): dev-only, or behind the `debug_bridge_enabled` flag.
// It reports the game state and accepts a few commands. Maestro drives it through a deep link:
//   exp://127.0.0.1:8081/--/debug?cmd=grant_coins&amount=500
//   trophylake://debug?cmd=set_date_seed&date=20270118
import type { DateKey } from '../data/types';
import { dateKeyUtc } from '../game/rng';
import type { CatchRecord, GameStore, ScreenName } from '../state/gameStore';

export type DebugCommand =
  | { type: 'force_bite' }
  | { type: 'set_date_seed'; dateKey: DateKey | null }
  | { type: 'grant_coins'; amount: number }
  /** QA and fps runs: a bot holds the reel whenever the needle is below the sweet spot's centre. */
  | { type: 'auto_reel'; on: boolean }
  /** QA runs: a bot hooks every bite at once (a Maestro tap on the live 3D screen can miss the window). */
  | { type: 'auto_hook'; on: boolean }
  /** QA: mark `first_session_complete` as fired now, which opens the starter offer's 72 h window. No event is logged. */
  | { type: 'first_session_done' };

export interface DebugSnapshot {
  enabled: boolean;
  screen: ScreenName;
  coins: number;
  lastCatch: CatchRecord | null;
  fps: number;
  /** The Today's Lake seed in use (the override, or today's UTC date). */
  dateKey: DateKey;
  /** Trophies mounted on the cabin wall (the first one is the first-session reward). */
  mountedTrophies: number;
  /** First-session tutorial progress: -1 before it begins, 5 when the first trophy is mounted. */
  tutorialStep: number;
}

export type DebugResult = { ok: true } | { ok: false; error: string };

const DATE_KEY = /^\d{8}$/;
const MAX_GRANT = 1_000_000;

/** Parses deep-link query params into a command. Returns null when there's no valid command. */
export function parseDebugCommand(params: Record<string, string | string[] | undefined>): DebugCommand | null {
  const one = (k: string) => {
    const v = params[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const on = () => one('on') !== '0' && one('on') !== 'false';
  switch (one('cmd')) {
    case 'force_bite':
      return { type: 'force_bite' };
    case 'grant_coins': {
      const amount = Number(one('amount') ?? '100');
      return Number.isInteger(amount) && amount > 0 && amount <= MAX_GRANT ? { type: 'grant_coins', amount } : null;
    }
    case 'auto_reel':
      return { type: 'auto_reel', on: on() };
    case 'auto_hook':
      return { type: 'auto_hook', on: on() };
    case 'first_session_done':
      return { type: 'first_session_done' };
    case 'set_date_seed': {
      const date = one('date');
      if (!date || date === 'today') return { type: 'set_date_seed', dateKey: null };
      return DATE_KEY.test(date) ? { type: 'set_date_seed', dateKey: date } : null;
    }
    default:
      return null;
  }
}

export function createDebugBridge(deps: { store: GameStore; enabled: () => boolean; now?: () => Date }) {
  const biteListeners = new Set<() => void>();
  let fpsSource: () => number = () => 0;
  let lastResult: DebugResult | null = null;
  let autoReel = false;
  let autoHook = false;

  const execute = (command: DebugCommand): DebugResult => {
    if (!deps.enabled()) return { ok: false, error: 'debug bridge is off' };
    switch (command.type) {
      case 'grant_coins':
        // Before the save loads, `merge` would put the saved coins back over the grant.
        if (!deps.store.getState().hydrated) return { ok: false, error: 'save not loaded' };
        deps.store.getState().grantCoins(command.amount);
        return { ok: true };
      case 'set_date_seed':
        deps.store.getState().setDateSeedOverride(command.dateKey);
        return { ok: true };
      case 'auto_reel':
        autoReel = command.on;
        return { ok: true };
      case 'auto_hook':
        autoHook = command.on;
        return { ok: true };
      case 'first_session_done': {
        if (!deps.store.getState().hydrated) return { ok: false, error: 'save not loaded' };
        const fs = deps.store.getState().firstSession;
        if (fs.completedAt === null) deps.store.setState({ firstSession: { ...fs, completedAt: (deps.now ?? (() => new Date()))().getTime() } });
        return { ok: true };
      }
      case 'force_bite':
        // The fishing loop subscribes with onForceBite while the line is out.
        if (biteListeners.size === 0) return { ok: false, error: 'no line in the water' };
        biteListeners.forEach((fn) => fn());
        return { ok: true };
    }
  };

  const dateKey = (): DateKey => deps.store.getState().dateSeedOverride ?? dateKeyUtc((deps.now ?? (() => new Date()))());

  return {
    isEnabled: () => deps.enabled(),

    snapshot(): DebugSnapshot {
      const s = deps.store.getState();
      return {
        enabled: deps.enabled(),
        screen: s.screen,
        coins: s.coins,
        lastCatch: s.lastCatch,
        fps: Math.round(fpsSource()),
        dateKey: dateKey(),
        mountedTrophies: s.collection.filter((k) => k.mounted).length,
        tutorialStep: s.firstSession.tutorialStep,
      };
    },

    run(command: DebugCommand): DebugResult {
      lastResult = execute(command);
      return lastResult;
    },

    /** Result of the most recent command, for the debug viewer. */
    lastResult: () => lastResult,

    /** The fishing loop registers here so QA can force a bite. Returns an unsubscribe function. */
    onForceBite(listener: () => void): () => void {
      biteListeners.add(listener);
      return () => biteListeners.delete(listener);
    },

    /** The 3D scene registers its fps sampler (a ref read, never store state). */
    setFpsSource(source: () => number): void {
      fpsSource = source;
    },

    /** Whether the `auto_reel` bot is on (and the bridge is enabled). The reel HUD polls it. */
    autoReel: () => autoReel && deps.enabled(),

    /** Whether the `auto_hook` bot is on (and the bridge is enabled). The fishing loop polls it. */
    autoHook: () => autoHook && deps.enabled(),

    /** Today's Lake seed in use. Game code reads this instead of the clock directly. */
    dateKey,
  };
}

export type DebugBridge = ReturnType<typeof createDebugBridge>;
